import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  AuditMode,
  CoreModuleConfig,
  CustomAuditRule,
  DrawingExtractionResult,
  PART_CATEGORY_LABELS,
  PartCategory,
} from '../shared/auditTypes';

const PRIMARY_AUDIT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_AUDIT_MODEL = 'gemini-3.1-flash-lite';

export class AuditApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'AuditApiError';
    this.statusCode = statusCode;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AuditApiError('服务器未配置 GEMINI_API_KEY，请在设置面板的 Secrets 中配置后重试。', 403);
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Lightweight serial queue to prevent concurrent burst 429 rate-limit collisions
let queueTail: Promise<void> = Promise.resolve();
let lastCallCompletedAt = 0;

async function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const prev = queueTail;
  let release!: () => void;
  queueTail = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  try {
    const elapsed = Date.now() - lastCallCompletedAt;
    if (lastCallCompletedAt > 0 && elapsed < 1200) {
      await new Promise((r) => setTimeout(r, 1200 - elapsed));
    }
    return await fn();
  } finally {
    lastCallCompletedAt = Date.now();
    release();
  }
}

function extractRetryDelayMs(errMsg: string, attempt: number): number {
  const match = errMsg.match(/retryDelay["']?\s*:\s*["']?(\d+(?:\.\d+)?)s/i);
  if (match) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0 && secs <= 20) {
      return Math.ceil(secs * 1000) + 500;
    }
  }
  return Math.min(8000, 2500 * attempt);
}

const boundingBoxSchema = {
  type: Type.ARRAY,
  items: { type: Type.INTEGER },
  description: '归一化边界框 [ymin, xmin, ymax, xmax]，整数范围 0 到 1000；若无法定位可返回空数组。',
};

const drawingExtractionSchema = {
  type: Type.OBJECT,
  properties: {
    detectedCategory: {
      type: Type.STRING,
      description: '识别的零件工艺类型：lathe（车床件）、cnc（CNC件）或 sheet_metal（钣金件）。',
    },
    categoryReason: {
      type: Type.STRING,
      description: '简明几何与工艺分类依据（20字以内）。',
    },
    titleBlock: {
      type: Type.OBJECT,
      properties: {
        drawingNumber: { type: Type.STRING, nullable: true, description: '右下角标题栏图号' },
        topCornerDrawingNumber: {
          type: Type.STRING,
          nullable: true,
          description: '图框左上角（通常倒置印刷）的图号文字；若无则为 null。',
        },
        material: { type: Type.STRING, nullable: true, description: '材质牌号，如 S45C、SUS304、A6061、SKD11、SUJ2、优力胶' },
        surfaceTreatment: {
          type: Type.STRING,
          nullable: true,
          description: '表面处理/表处（如 镀硬铬、镀镍、拉丝、喷砂亮银、硬质阳极、本色阳极、无）。注意国内模板常将表处填在 HARDNESS 栏，请正确提取且不要将其报为填写错误。',
        },
        hardnessInTitleBlock: {
          type: Type.STRING,
          nullable: true,
          description: '标题栏中填写的热处理或硬度要求（如 HRC58-62），仅在确有硬度数值时填写。',
        },
        scale: { type: Type.STRING, nullable: true, description: '比例，如 1:1、1:2、5:1' },
        revision: { type: Type.STRING, nullable: true, description: '版本号（REV. 栏），如 A、B、01' },
        drawnBy: { type: Type.STRING, nullable: true, description: '制图/绘图员署名（DRAWN BY 栏）' },
        checkedBy: { type: Type.STRING, nullable: true, description: '设计/校对署名（CHECKED BY 栏）' },
        approvedBy: { type: Type.STRING, nullable: true, description: '审核/批准署名（APPROVED BY 栏）' },
        quantity: { type: Type.STRING, nullable: true, description: '数量（QTY 栏）' },
        projectName: { type: Type.STRING, nullable: true, description: '项目/设备名称' },
        companyName: { type: Type.STRING, nullable: true, description: '公司名称' },
        sheetSize: { type: Type.STRING, nullable: true, description: '图幅大小，如 A4、A3' },
        hasGeneralToleranceTable: { type: Type.BOOLEAN, description: '标题栏是否包含未注公差表。' },
        hasProjectionSymbol: { type: Type.BOOLEAN, description: '标题栏是否包含投影视角符号。' },
        titleBlockErrors: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '仅记录真正的标题栏填错（错别字、文字串行重叠）；严禁把 HARDNESS 栏填表处或 CHECKED/APPROVED 留空记为错误！无错误返回空数组。',
        },
        titleBlockBox: boundingBoxSchema,
      },
      required: [
        'drawingNumber',
        'material',
        'surfaceTreatment',
        'hardnessInTitleBlock',
        'scale',
        'revision',
        'drawnBy',
        'checkedBy',
        'approvedBy',
        'hasGeneralToleranceTable',
        'hasProjectionSymbol',
        'titleBlockErrors',
      ],
    },
    drawingNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '图面技术要求/注意事项原文列表。',
    },
    hardnessInNotes: {
      type: Type.STRING,
      nullable: true,
      description: '图面技术注释中的硬度要求原文（如优力胶 邵氏90A），无则为 null。',
    },
    notesAnalysis: {
      type: Type.OBJECT,
      properties: {
        hasNotesBlock: { type: Type.BOOLEAN, description: '图面是否存在技术要求/注意事项文字块。' },
        hasSurfaceRoughnessNote: { type: Type.BOOLEAN, description: '图面是否标注了未注表面粗糙度（如 未注 1.6）。' },
        surfaceRoughnessValue: { type: Type.STRING, nullable: true, description: '未注表面粗糙度值' },
        hasChamferOrDeburrNote: { type: Type.BOOLEAN, description: '注释中是否包含未注倒角/清角/去毛刺说明。' },
        missingNotes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '缺失的必要工艺注释（无则返回空数组）。',
        },
        notesBox: boundingBoxSchema,
        roughnessBox: boundingBoxSchema,
      },
      required: [
        'hasNotesBlock',
        'hasSurfaceRoughnessNote',
        'hasChamferOrDeburrNote',
        'missingNotes',
      ],
    },
    viewsAnalysis: {
      type: Type.OBJECT,
      properties: {
        viewCount: {
          type: Type.INTEGER,
          description: '正交投影视图总数（不含3D轴测图）。必须仔细扫描图面上下左右全区域，把主视图下方/上方/侧方的细薄板厚截面视图（如L型/U型折弯轮廓、窄条侧视图，哪怕极细或仅标1个板厚尺寸/无尺寸）全部计入！第一角与第三角投影均合法！',
        },
        hasThreeViews: {
          type: Type.BOOLEAN,
          description: '是否具备完整表达被加工要素的视图（常规至少2个正交投影视图，视图数量不强制要求，无论第一视角还是第三视角均合格，缺少视图不算红区）。',
        },
        projectionMethod: { type: Type.STRING, description: '投影方式，如 第一角投影 / 第三角投影（两者均合法）。' },
        missingViews: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '视图数量不强制要求、缺少视图不算红区；只要现有视图能完整表达被加工要素则返回空数组。',
        },
        viewIssues: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '禁止把视图数量少于3个、第一角/第三角投影差异或“某视图未标尺寸”记为问题；无严重投影错误返回空数组。',
        },
        missingViewRegionBox: boundingBoxSchema,
        detectedViews: {
          type: Type.ARRAY,
          description: '必须逐一列出图面中发现的每一个正交视图（例如主视图、右/左视图、俯/仰视图/下方L型薄板轮廓视图），不要遗漏主视图正下方或正上方的细薄轮廓视图！',
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: '视图名称，如 主视图、左视图、右视图、俯视图、仰视图' },
              description: { type: Type.STRING, description: '简明视图位置与轮廓特征（如 中上矩形主视图、下方L型折弯轮廓视图、右侧双孔侧视图）' },
              box: boundingBoxSchema,
            },
            required: ['name', 'description'],
          },
        },
      },
      required: [
        'viewCount',
        'hasThreeViews',
        'projectionMethod',
        'missingViews',
        'viewIssues',
        'detectedViews',
      ],
    },
    envelopeDimensions: {
      type: Type.OBJECT,
      properties: {
        isComplete: { type: Type.BOOLEAN, description: '最大包络尺寸（长×宽×高，车床件为最大外径×总长）只要在图面任意视图中能找到即 true。' },
        length: { type: Type.STRING, nullable: true, description: '最大长度，如 104.0mm' },
        width: { type: Type.STRING, nullable: true, description: '最大宽度，如 40.0mm；车床回转体填最大外径如 Ø6.0mm' },
        height: { type: Type.STRING, nullable: true, description: '最大高度/厚度，如 8.0mm；车床回转体填最大外径如 Ø6.0mm' },
        outerDiameter: { type: Type.STRING, nullable: true, description: '车床回转体最大外径，如 Ø6.0mm' },
        summary: { type: Type.STRING, description: '包络尺寸简明说明' },
        missingDimensions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '缺失的包络方向（长/宽/高）；齐全返回空数组。',
        },
        dimensionBoxes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              box: boundingBoxSchema,
            },
            required: ['label', 'box'],
          },
        },
      },
      required: ['isComplete', 'length', 'width', 'height', 'summary', 'missingDimensions', 'dimensionBoxes'],
    },
    centerlineAnalysis: {
      type: Type.OBJECT,
      description: '规则5与规则7专项核验：对称方式标注视图中心线（尺寸链/坐标标注视图无需对称中心线） + 所有视图的孔中心线。',
      properties: {
        dimensioningStyle: {
          type: Type.STRING,
          description: '图面主要尺寸标注方式：chain_or_coordinate（尺寸链标注或从0基准起步的坐标标注） | symmetric（以中心轴向两侧对称标注） | mixed（混合）。注意：尺寸链/坐标标注方式下的视图不需要对称中心线！',
        },
        hasSymmetricalDimensionedView: {
          type: Type.BOOLEAN,
          description: '仅当视图明确采用对称方式标注（非尺寸链、非从0起步的单边坐标标注）时才为 true；尺寸链/坐标标注方式必须为 false！',
        },
        symmetricalViewsHaveCenterline: {
          type: Type.BOOLEAN,
          description: '若为尺寸链/坐标标注方式或无对称标注视图，必须为 true；仅当存在对称标注视图且缺失对称中心线时才为 false。',
        },
        viewCenterlineChecks: {
          type: Type.ARRAY,
          description: '逐个检查图面上的每一个正交视图（主视图、俯/仰视图、左/右视图、剖视图），逐一核验该视图内所有孔（圆孔、侧壁小孔、腰型孔、虚线孔、剖面孔）是否全部添加了孔中心线！',
          items: {
            type: Type.OBJECT,
            properties: {
              viewName: { type: Type.STRING, description: '视图名称，如 主视图、俯视图、右视图、左视图、剖视图' },
              hasHolesInView: { type: Type.BOOLEAN, description: '该视图内是否存在任何孔特征（圆孔、腰型孔、侧壁螺纹底孔、或虚线/剖面孔投影）' },
              allHolesHaveCenterlineInView: {
                type: Type.BOOLEAN,
                description: '该视图内每个孔是否都有自身中心线（圆孔自身带+十字线即可，即使十字线较短或两孔间未画连通线也算已有中心线！仅有单侧尺寸界线而圆内无交叉+的算缺中心线；虚线孔/剖面孔须有轴向中心线）。',
              },
              missingNote: { type: Type.STRING, nullable: true, description: '若缺中心线，简明写明哪处孔缺中心线（如 60.0与20.0处侧孔缺十字中心线）' },
              box: boundingBoxSchema,
            },
            required: ['viewName', 'hasHolesInView', 'allHolesHaveCenterlineInView'],
          },
        },
        allHolesHaveCenterline: {
          type: Type.BOOLEAN,
          description: '是否所有视图（主视图、俯/仰视图、左/右视图、剖视图）中的每一个孔都画有孔中心线！只要任意一个视图有任意一个孔（包括侧视图上的小圆孔、虚线孔）缺少中心线，必须为 false！',
        },
        missingSymmetryDetails: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              issueType: { type: Type.STRING, description: 'missing_symmetry_centerline' },
              description: { type: Type.STRING, description: '简明说明哪个对称视图缺中心线（15字以内）' },
              box: boundingBoxSchema,
            },
            required: ['issueType', 'description'],
          },
        },
        missingHoleCenterlineDetails: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              issueType: { type: Type.STRING, description: 'missing_hole_centerline' },
              description: { type: Type.STRING, description: '写明视图名称+哪处孔缺中心线（如 右视图60.0/20.0侧孔缺十字中心线）' },
              box: boundingBoxSchema,
            },
            required: ['issueType', 'description'],
          },
        },
        summary: { type: Type.STRING, description: '全视图中心线核验简明摘要' },
      },
      required: [
        'dimensioningStyle',
        'hasSymmetricalDimensionedView',
        'symmetricalViewsHaveCenterline',
        'viewCenterlineChecks',
        'allHolesHaveCenterline',
        'missingSymmetryDetails',
        'missingHoleCenterlineDetails',
        'summary',
      ],
    },
    dimensionDefects: {
      type: Type.ARRAY,
      description: '仅报告明显的尺寸矛盾/标错。严格遵守：同类孔（含同直径的圆形销孔与腰型销孔）只要有一处标注即合格，腰型销孔不标注算绿区；允许视图无任何尺寸；允许沉孔/螺丝孔/通孔漏标X/Y定位尺寸；允许同类销孔X/Y只标一个尺寸；表面粗糙度不做要求！绝不误报！',
      items: {
        type: Type.OBJECT,
        properties: {
          defectType: {
            type: Type.STRING,
            description: 'missing_dimension | wrong_dimension | missing_tolerance | conflict_dimension',
          },
          description: { type: Type.STRING, description: '简明尺寸缺陷描述（20字以内）' },
          suggestion: { type: Type.STRING, description: '简明修改建议' },
          severity: { type: Type.STRING, description: 'fail 或 warning' },
          box: boundingBoxSchema,
        },
        required: ['defectType', 'description', 'suggestion', 'severity'],
      },
    },
    sheetMetalThickness: {
      type: Type.OBJECT,
      properties: {
        hasThicknessAnnotation: { type: Type.BOOLEAN, description: '钣金件是否标注板材厚度（如 T=2mm）。' },
        thicknessValue: { type: Type.STRING, nullable: true, description: '板厚原文，如 T=2mm' },
        locationDescription: { type: Type.STRING, nullable: true, description: '位置说明' },
        box: boundingBoxSchema,
      },
      required: ['hasThicknessAnnotation', 'thicknessValue'],
    },
    dowelPinHoles: {
      type: Type.OBJECT,
      properties: {
        hasPinHoles: {
          type: Type.BOOLEAN,
          description: '是否存在定位销孔。严格限定：①钣金类零件（sheet_metal）不存在定位销孔，必须返回 false 且 holes 为 []！②销孔直径只可能是 Ø2、Ø3、Ø4、Ø5、Ø6、Ø8、Ø10（含 .0），除这7种规格之外的孔（如 Ø3.4、Ø3.3、Ø4.5、Ø5.5、Ø6.6、Ø9、Ø12 等螺丝过孔/腰型安装孔/沉孔/螺纹底孔）一律不是销孔！',
        },
        summary: { type: Type.STRING, description: '简明摘要' },
        holes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              callout: {
                type: Type.STRING,
                description: '仅限 Ø2/Ø3/Ø4/Ø5/Ø6/Ø8/Ø10 销孔标注原文，如 2 x Ø4.0 +0.01/0（非此7种直径的孔严禁写入）',
              },
              holeShape: { type: Type.STRING, description: 'round（圆形销孔） | slotted（腰型/长圆销孔） | mixed（同径圆形+腰型销孔归为一类）' },
              nominalDiameter: { type: Type.STRING, nullable: true, description: '公称直径数字，仅限 2、3、4、5、6、8、10（如 4.0、3.0）' },
              expectedCount: { type: Type.INTEGER, description: '该组销孔总数（含同径腰型销孔）' },
              symbolMarkedCount: { type: Type.INTEGER, description: '该组绘有黑白四象限销钉符号的孔数（>=1 即满足同类一处标注规范）' },
              hasPinSymbol: {
                type: Type.BOOLEAN,
                description: '同类销孔（含同直径的圆形销孔与腰型销孔）只要至少有一处绘有标准黑白四象限销钉符号即为 true！',
              },
              pinSymbolDescription: { type: Type.STRING, description: '销钉符号简明说明' },
              hasDiameterTolerance: { type: Type.BOOLEAN, description: '该组销孔（含同径圆形+腰型）是否至少有一处标有孔径公差（如 +0.01/0、H7）。' },
              diameterToleranceText: { type: Type.STRING, nullable: true, description: '孔径公差原文' },
              hasPositionTolerance: { type: Type.BOOLEAN, description: '位置公差标记（同类销孔X/Y只标一个尺寸也合法）' },
              positionToleranceText: { type: Type.STRING, nullable: true, description: '位置公差原文' },
              notes: { type: Type.STRING, description: '简明说明' },
              box: boundingBoxSchema,
              missingSymbolBox: boundingBoxSchema,
            },
            required: [
              'callout',
              'holeShape',
              'expectedCount',
              'symbolMarkedCount',
              'hasPinSymbol',
              'pinSymbolDescription',
              'hasDiameterTolerance',
              'hasPositionTolerance',
              'notes',
            ],
          },
        },
      },
      required: ['hasPinHoles', 'summary', 'holes'],
    },
    extensionRuleResults: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          ruleId: { type: Type.STRING },
          status: { type: Type.STRING, description: 'pass | fail | warning | na' },
          summary: { type: Type.STRING, description: '一句话简洁结论' },
          detail: { type: Type.STRING },
          evidence: { type: Type.STRING },
          suggestion: { type: Type.STRING, nullable: true },
          box: boundingBoxSchema,
        },
        required: ['ruleId', 'status', 'summary', 'detail', 'evidence'],
      },
    },
  },
  required: [
    'detectedCategory',
    'categoryReason',
    'titleBlock',
    'drawingNotes',
    'notesAnalysis',
    'viewsAnalysis',
    'envelopeDimensions',
    'centerlineAnalysis',
    'dimensionDefects',
    'sheetMetalThickness',
    'dowelPinHoles',
    'extensionRuleResults',
  ],
};

function sanitizeBox(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((n) => Math.round(Number(n)));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [y1, x1, y2, x2] = nums.map((n) => Math.max(0, Math.min(1000, n)));
  if (y2 <= y1 || x2 <= x1) return null;
  return [y1, x1, y2, x2];
}

function normalizeExtraction(raw: any): DrawingExtractionResult {
  const validCats = ['lathe', 'cnc', 'sheet_metal'];
  const detectedCategory = validCats.includes(raw?.detectedCategory)
    ? raw.detectedCategory
    : 'cnc';

  const validDefectTypes = [
    'missing_dimension',
    'wrong_dimension',
    'missing_tolerance',
    'conflict_dimension',
  ];

  return {
    detectedCategory,
    categoryReason: String(raw?.categoryReason || '根据零件几何特征识别'),
    titleBlock: {
      drawingNumber: raw?.titleBlock?.drawingNumber ?? null,
      topCornerDrawingNumber: raw?.titleBlock?.topCornerDrawingNumber ?? null,
      material: raw?.titleBlock?.material ?? null,
      surfaceTreatment: raw?.titleBlock?.surfaceTreatment ?? null,
      hardnessInTitleBlock: raw?.titleBlock?.hardnessInTitleBlock ?? null,
      scale: raw?.titleBlock?.scale ?? null,
      revision: raw?.titleBlock?.revision ?? null,
      drawnBy: raw?.titleBlock?.drawnBy ?? null,
      checkedBy: raw?.titleBlock?.checkedBy ?? null,
      approvedBy: raw?.titleBlock?.approvedBy ?? null,
      quantity: raw?.titleBlock?.quantity ?? null,
      projectName: raw?.titleBlock?.projectName ?? null,
      companyName: raw?.titleBlock?.companyName ?? null,
      sheetSize: raw?.titleBlock?.sheetSize ?? null,
      hasGeneralToleranceTable: raw?.titleBlock?.hasGeneralToleranceTable !== false,
      hasProjectionSymbol: raw?.titleBlock?.hasProjectionSymbol !== false,
      titleBlockErrors: Array.isArray(raw?.titleBlock?.titleBlockErrors)
        ? raw.titleBlock.titleBlockErrors.map(String)
        : [],
      titleBlockBox: sanitizeBox(raw?.titleBlock?.titleBlockBox),
    },
    drawingNotes: Array.isArray(raw?.drawingNotes) ? raw.drawingNotes.map(String) : [],
    hardnessInNotes: raw?.hardnessInNotes ?? null,
    notesAnalysis: {
      hasNotesBlock: Boolean(raw?.notesAnalysis?.hasNotesBlock),
      hasSurfaceRoughnessNote: Boolean(raw?.notesAnalysis?.hasSurfaceRoughnessNote),
      surfaceRoughnessValue: raw?.notesAnalysis?.surfaceRoughnessValue ?? null,
      hasChamferOrDeburrNote: Boolean(raw?.notesAnalysis?.hasChamferOrDeburrNote),
      missingNotes: Array.isArray(raw?.notesAnalysis?.missingNotes)
        ? raw.notesAnalysis.missingNotes.map(String)
        : [],
      notesBox: sanitizeBox(raw?.notesAnalysis?.notesBox),
      roughnessBox: sanitizeBox(raw?.notesAnalysis?.roughnessBox),
    },
    viewsAnalysis: {
      viewCount: Number(raw?.viewsAnalysis?.viewCount ?? 0),
      hasThreeViews: Boolean(raw?.viewsAnalysis?.hasThreeViews),
      projectionMethod: String(raw?.viewsAnalysis?.projectionMethod || '未标明'),
      missingViews: Array.isArray(raw?.viewsAnalysis?.missingViews)
        ? raw.viewsAnalysis.missingViews.map(String)
        : [],
      viewIssues: Array.isArray(raw?.viewsAnalysis?.viewIssues)
        ? raw.viewsAnalysis.viewIssues.map(String)
        : [],
      missingViewRegionBox: sanitizeBox(raw?.viewsAnalysis?.missingViewRegionBox),
      detectedViews: Array.isArray(raw?.viewsAnalysis?.detectedViews)
        ? raw.viewsAnalysis.detectedViews.map((v: any) => ({
            name: String(v?.name || '视图'),
            description: String(v?.description || ''),
            box: sanitizeBox(v?.box),
          }))
        : [],
    },
    envelopeDimensions: {
      isComplete: Boolean(raw?.envelopeDimensions?.isComplete),
      length: raw?.envelopeDimensions?.length ?? null,
      width: raw?.envelopeDimensions?.width ?? null,
      height: raw?.envelopeDimensions?.height ?? null,
      outerDiameter: raw?.envelopeDimensions?.outerDiameter ?? null,
      summary: String(raw?.envelopeDimensions?.summary || ''),
      missingDimensions: Array.isArray(raw?.envelopeDimensions?.missingDimensions)
        ? raw.envelopeDimensions.missingDimensions.map(String)
        : [],
      dimensionBoxes: Array.isArray(raw?.envelopeDimensions?.dimensionBoxes)
        ? raw.envelopeDimensions.dimensionBoxes
            .map((d: any) => ({
              label: String(d?.label || '包络尺寸'),
              box: sanitizeBox(d?.box),
            }))
            .filter((d: any) => d.box !== null)
        : [],
    },
    centerlineAnalysis: {
      dimensioningStyle: ['chain_or_coordinate', 'symmetric', 'mixed'].includes(
        raw?.centerlineAnalysis?.dimensioningStyle,
      )
        ? raw.centerlineAnalysis.dimensioningStyle
        : 'chain_or_coordinate',
      hasSymmetricalDimensionedView: Boolean(raw?.centerlineAnalysis?.hasSymmetricalDimensionedView),
      symmetricalViewsHaveCenterline:
        raw?.centerlineAnalysis?.symmetricalViewsHaveCenterline !== false,
      allHolesHaveCenterline: raw?.centerlineAnalysis?.allHolesHaveCenterline !== false,
      viewCenterlineChecks: Array.isArray(raw?.centerlineAnalysis?.viewCenterlineChecks)
        ? raw.centerlineAnalysis.viewCenterlineChecks.map((vc: any) => ({
            viewName: String(vc?.viewName || '视图'),
            hasHolesInView: Boolean(vc?.hasHolesInView),
            allHolesHaveCenterlineInView: vc?.allHolesHaveCenterlineInView !== false,
            missingNote: vc?.missingNote ?? null,
            box: sanitizeBox(vc?.box),
          }))
        : [],
      missingSymmetryDetails: Array.isArray(raw?.centerlineAnalysis?.missingSymmetryDetails)
        ? raw.centerlineAnalysis.missingSymmetryDetails.map((item: any) => ({
            issueType: 'missing_symmetry_centerline' as const,
            description: String(item?.description || '对称视图缺中心线'),
            box: sanitizeBox(item?.box),
          }))
        : [],
      missingHoleCenterlineDetails: Array.isArray(
        raw?.centerlineAnalysis?.missingHoleCenterlineDetails,
      )
        ? raw.centerlineAnalysis.missingHoleCenterlineDetails.map((item: any) => ({
            issueType: 'missing_hole_centerline' as const,
            description: String(item?.description || '孔缺十字中心线'),
            box: sanitizeBox(item?.box),
          }))
        : [],
      summary: String(raw?.centerlineAnalysis?.summary || ''),
    },
    dimensionDefects: Array.isArray(raw?.dimensionDefects)
      ? raw.dimensionDefects.map((d: any) => ({
          defectType: validDefectTypes.includes(d?.defectType)
            ? d.defectType
            : 'missing_dimension',
          description: String(d?.description || '尺寸标注异常'),
          suggestion: String(d?.suggestion || '请核对修正'),
          severity: d?.severity === 'fail' ? 'fail' : 'warning',
          box: sanitizeBox(d?.box),
        }))
      : [],
    sheetMetalThickness: {
      hasThicknessAnnotation: Boolean(raw?.sheetMetalThickness?.hasThicknessAnnotation),
      thicknessValue: raw?.sheetMetalThickness?.thicknessValue ?? null,
      locationDescription: raw?.sheetMetalThickness?.locationDescription ?? null,
      box: sanitizeBox(raw?.sheetMetalThickness?.box),
    },
    dowelPinHoles: {
      hasPinHoles: Boolean(raw?.dowelPinHoles?.hasPinHoles),
      summary: String(raw?.dowelPinHoles?.summary || ''),
      holes: Array.isArray(raw?.dowelPinHoles?.holes)
        ? raw.dowelPinHoles.holes.map((h: any) => ({
            callout: String(h?.callout || '销孔'),
            holeShape: ['round', 'slotted', 'mixed'].includes(h?.holeShape) ? h.holeShape : 'round',
            nominalDiameter: h?.nominalDiameter ?? null,
            expectedCount:
              typeof h?.expectedCount === 'number' && h.expectedCount > 0
                ? Math.round(h.expectedCount)
                : undefined,
            symbolMarkedCount:
              typeof h?.symbolMarkedCount === 'number' && h.symbolMarkedCount >= 0
                ? Math.round(h.symbolMarkedCount)
                : undefined,
            hasPinSymbol: Boolean(h?.hasPinSymbol),
            pinSymbolDescription: String(h?.pinSymbolDescription || ''),
            hasDiameterTolerance: Boolean(h?.hasDiameterTolerance),
            diameterToleranceText: h?.diameterToleranceText ?? null,
            hasPositionTolerance: Boolean(h?.hasPositionTolerance),
            positionToleranceText: h?.positionToleranceText ?? null,
            notes: String(h?.notes || ''),
            box: sanitizeBox(h?.box),
            missingSymbolBox: sanitizeBox(h?.missingSymbolBox),
          }))
        : [],
    },
    extensionRuleResults: Array.isArray(raw?.extensionRuleResults)
      ? raw.extensionRuleResults.map((r: any) => ({
          ruleId: String(r?.ruleId || ''),
          status: ['pass', 'fail', 'warning', 'na'].includes(r?.status) ? r.status : 'warning',
          summary: String(r?.summary || ''),
          detail: String(r?.detail || ''),
          evidence: String(r?.evidence || ''),
          suggestion: r?.suggestion ?? undefined,
          box: sanitizeBox(r?.box),
        }))
      : [],
  };
}

export async function extractDrawingWithGemini(params: {
  fileName: string;
  pdfBase64: string;
  renderedImageBase64?: string;
  partCategory: PartCategory;
  auditMode?: AuditMode;
  enabledCustomRules: CustomAuditRule[];
  coreModuleConfigs?: CoreModuleConfig[];
}): Promise<DrawingExtractionResult> {
  const ai = getGeminiClient();

  const customCoreGuidance = (params.coreModuleConfigs ?? [])
    .filter((m) => m.enabled && m.customGuidance.trim().length > 0)
    .map((m) => `- [${m.ruleCode} ${m.name}] ${m.customGuidance.trim()}`);

  const coreGuidanceBlock =
    customCoreGuidance.length > 0
      ? `\n\n【用户自定义核心审图模块补充条件（请优先遵守）】\n${customCoreGuidance.join('\n')}`
      : '';

  const customRuleBlock =
    params.enabledCustomRules.length > 0
      ? `\n\n【启用的扩展审图规则】请逐条核验并返回 extensionRuleResults：\n${params.enabledCustomRules
          .map(
            (r) =>
              `- ruleId="${r.id}" | 规则="${r.name}" | 适用=${r.applicableCategories.join(',')} | 要求：${r.promptInstruction}`,
          )
          .join('\n')}`
      : '\n\n【扩展审图规则】无，extensionRuleResults 返回 []。';

  const categoryHint =
    params.partCategory === 'auto'
      ? '请自动判定零件类型（lathe 车床件 / cnc CNC件 / sheet_metal 钣金件）。'
      : `用户指定零件类型为：${PART_CATEGORY_LABELS[params.partCategory]}（${params.partCategory}）。`;

  const systemInstruction = `你是资深机械设计审图工程师，严格按照以下企业审图标准提取工程图信息并查漏查错（结论务必简洁精准、杜绝误报）：

【必须严格遵守的 8 条审图规则】
1. **标题栏与签名**：
   - 提取图号（含左上角倒置图号）、材质、表处、标题栏硬度、比例、版本、制图(DRAWN BY)、设计/校对(CHECKED BY)、审核(APPROVED BY)。
   - **企业图框惯例**：HARDNESS 栏填写表面处理（如 拉丝、镀硬铬、无、喷砂亮银、阳极）完全合法！请直接提取到 surfaceTreatment，**严禁将其记为 titleBlockErrors**！
   - 设计/校对、审核、制图三个署名栏中**只要有一个签名即算绿区**；版本号（REV.）留空不算红区；严禁把 CHECKED BY、APPROVED BY 或 REV. 留空记为错误。

2. **同类孔（含同直径的圆形销孔与腰型销孔）一处标注算绿区**：
   - 同类销孔、沉头孔、腰形孔、螺纹孔、通孔等，只要有**至少一处**标注了规格/销钉符号，就算绿区。
   - **特别规定**：**直径相同的腰型销孔（长圆销孔）和圆形销孔归到同一类！** 只要圆形销孔（或腰型销孔）其中之一已标出规格、公差与销钉符号，图面上同直径的腰型销孔不单独标注尺寸/符号也算**绿区**，请合并为同一组（holeShape: "mixed"），严禁把未单独标注的同径腰型销孔报为漏标或写入 dimensionDefects！

3. **视图表达与最大包络尺寸（长×宽×高）**：
   - 常规具备 2 个及以上正交投影视图即可，**视图数量不作硬性要求，只要视图能完整表达被加工要素即可，缺少视图不算红区**！请如实扫描图面上下左右全部正交视图（含细薄板厚轮廓视图）。
   - **第一视角投影与第三视角投影均完全合法，不算红区**；严禁把缺少视图或视图数量少于3个记入 dimensionDefects 或 viewIssues！
   - 外形最大包络尺寸（长×宽×高，车床回转体为最大外径×总长）**不限制分布在哪些视图里**，只要在图面任意视图上能完整读出长、宽、高就算绿区！**允许单个或多个视图无任何标注尺寸**（严禁因此报错）。

4. **允许非重点尺寸漏标**：
   - 允许沉孔、螺丝孔、通孔等非重点孔的 X/Y 方向定位尺寸漏标，严禁把这些写入 dimensionDefects！
   - dimensionDefects 仅用于报告真正的尺寸冲突/标错。

5. **对称标注视图中心线 vs 尺寸链标注（严禁误报！）**：
   - **尺寸链标注方式**（首尾相接的链式尺寸）以及**单边零点坐标标注方式**（从基准边 0 起步标注如 0 / 10.0 / 22.5 / 35.0 / 75.0 或 0 / 7.5 / 32.5）下的视图，**不需要绘制对称中心线**！此类视图必须设 dimensioningStyle = "chain_or_coordinate"、hasSymmetricalDimensionedView = false、symmetricalViewsHaveCenterline = true（算绿区）！
   - 仅当视图明确采用**对称标注方式**（以中心对称轴向两侧对称标尺寸）却没有对称中心线时，才判为红区。

6. **销孔范围限定（钣金无销孔 + 仅限 Ø2/Ø3/Ø4/Ø5/Ø6/Ø8/Ø10）**：
   - **钣金类零件不存在有销孔**：若零件属于钣金件（sheet_metal，折弯件/薄板件），**一律不判定销孔**，dowelPinHoles.hasPinHoles 必须为 false，holes 必须为 []！
   - **严格白名单**：定位销孔公称直径**只有 Ø2、Ø3、Ø4、Ø5、Ø6、Ø8、Ø10 这 7 种**（含 .0 如 Ø3.0、Ø4.0、Ø6.0）！**除开这 7 种直径之外的所有圆孔或腰型孔（例如 Ø3.4、Ø3.3、Ø4.5、Ø5.5、Ø5.8、Ø6.6、Ø9、Ø12 等普通螺丝过孔、腰型调整槽、沉头孔、螺纹底孔）一律不是销孔，严禁填入 dowelPinHoles.holes 或报缺销钉符号！**
   - 同类销孔（含同径圆形+腰型销孔）X/Y 方向可以只标注一个尺寸，不算漏标，严禁为此报错。仅核验该组至少有一处销钉符号（黑白四象限符号）以及孔径公差（如 +0.01/0、H7）。

7. **所有视图的孔中心线（宁缺毋滥，严禁对过小小孔误报！）**：
   - 逐视图检查孔中心线时，请注意：**对于大尺寸零件（如 500mm 以上长件）上的微小圆孔（如 Ø3~Ø6），整图缩放后十字中心线与圆孔会糊成小黑点，切勿因看不清而瞎猜缺中心线**（后端已配备精确 PDF 矢量几何校验器核查圆孔十字中心线）。
   - 仅当某个孔在画面上**清晰可辨**且明显为空心空白圆（无十字交叉）或明确缺少虚线孔轴向中心线时，才记入 missingHoleCenterlineDetails；若孔太小看不清或能看到十字线，一律设 allHolesHaveCenterlineInView = true！

8. **钣金板厚与图面注释**：
   - 钣金件必须有板厚标注（如 T=2mm）；检查技术要求注释块。**表面粗糙度不做审图要求**，严禁因缺少表面粗糙度而报错或写入 dimensionDefects / missingNotes。
   - 所有坐标框 box 使用 [ymin, xmin, ymax, xmax]（0~1000 归一化整数坐标），尽量精准框选问题区域。`;

  const mediaPart = params.pdfBase64
    ? {
        inlineData: {
          mimeType: 'application/pdf',
          data: params.pdfBase64,
        },
      }
    : {
        inlineData: {
          mimeType: 'image/png',
          data: params.renderedImageBase64 || '',
        },
      };

  const parts: any[] = [
    mediaPart,
    {
      text: `请按上述 8 条企业审图规则审核图纸「${params.fileName}」。\n${categoryHint}${coreGuidanceBlock}${customRuleBlock}\n请仔细识别所有正交视图（含主视图下方/侧方的薄板轮廓视图）、标题栏信息、材质表处/硬度、包络尺寸、销孔及清晰可见的中心线，返回简洁精准的 JSON。`,
    },
  ];

  const primaryThinking =
    params.auditMode === 'strict' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;

  const attemptPlan: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
    { model: PRIMARY_AUDIT_MODEL, thinkingLevel: primaryThinking },
    { model: PRIMARY_AUDIT_MODEL, thinkingLevel: ThinkingLevel.LOW },
    { model: FALLBACK_AUDIT_MODEL, thinkingLevel: ThinkingLevel.LOW },
    { model: FALLBACK_AUDIT_MODEL, thinkingLevel: ThinkingLevel.LOW },
  ];

  return runSerialized(async () => {
    let lastError: unknown;

    for (let i = 0; i < attemptPlan.length; i++) {
      const { model, thinkingLevel } = attemptPlan[i];
      try {
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: drawingExtractionSchema,
            thinkingConfig: {
              thinkingLevel,
            },
          },
        });

        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('模型未返回有效审核数据');
        }
        const parsed = JSON.parse(text);
        return normalizeExtraction(parsed);
      } catch (err: any) {
        lastError = err;
        const status = err?.status ?? err?.code;
        const msg = String(err?.message ?? err ?? '');
        const isQuotaOrTransient =
          status === 429 ||
          status === 503 ||
          status === 500 ||
          /\b(429|500|503)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|quota/i.test(msg);

        if (i < attemptPlan.length - 1 && isQuotaOrTransient) {
          const nextModelDiffers = attemptPlan[i + 1].model !== model;
          const delayMs = nextModelDiffers ? 800 : extractRetryDelayMs(msg, i + 1);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        break;
      }
    }

    const errMsg = lastError instanceof Error ? lastError.message : String(lastError);
    if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(errMsg)) {
      throw new AuditApiError(
        'Gemini API 密钥无效或权限不足，请在 Settings > Secrets 中检查 GEMINI_API_KEY。',
        403,
      );
    }
    if (/RESOURCE_EXHAUSTED|\b429\b|quota/i.test(errMsg)) {
      throw new AuditApiError(
        '当前 API 配额请求频率达到上限（429），请等待约 15–30 秒后重试；如需高频批量审图，可在 Settings > Secrets 中切换已开通计费的 API Key。',
        429,
      );
    }
    if (/UNAVAILABLE|\b503\b|high demand/i.test(errMsg)) {
      throw new AuditApiError('审图模型当前服务繁忙（503），请稍候几秒后点击「重试审核」。', 503);
    }
    throw new AuditApiError(`图纸解析失败：${errMsg}`, 500);
  });
}
