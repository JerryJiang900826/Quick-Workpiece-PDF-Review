import {
  AuditMode,
  CoreModuleConfig,
  CustomAuditRule,
  DrawingExtractionResult,
  PART_CATEGORY_LABELS,
  PartCategory,
} from '../shared/auditTypes';

export class AuditApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'AuditApiError';
    this.statusCode = statusCode;
  }
}

const boundingBoxJsonSchema = {
  type: 'array',
  items: { type: 'integer' },
  description: '归一化边界框 [ymin, xmin, ymax, xmax]，整数范围 0 到 1000；若无法定位可返回空数组。',
};

const nullableString = (description?: string) => ({
  type: ['string', 'null'],
  ...(description ? { description } : {}),
});

/**
 * Standard JSON Schema (Draft-07) for DrawingExtractionResult.
 * Directly consumable by `agy --json-schema <file>` and OpenAI-compatible structured outputs.
 */
export const DRAWING_EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    detectedCategory: {
      type: 'string',
      enum: ['lathe', 'cnc', 'sheet_metal'],
      description: '识别的零件工艺类型：lathe（车床件）、cnc（CNC件）或 sheet_metal（钣金件）。',
    },
    categoryReason: {
      type: 'string',
      description: '简明几何与工艺分类依据（20字以内）。',
    },
    titleBlock: {
      type: 'object',
      properties: {
        drawingNumber: nullableString('右下角标题栏图号'),
        topCornerDrawingNumber: nullableString('图框左上角（通常倒置印刷）的图号文字；若无则为 null。'),
        material: nullableString('材质牌号，如 S45C、SUS304、A6061、SKD11、SUJ2、优力胶'),
        surfaceTreatment: nullableString(
          '表面处理/表处（如 镀硬铬、镀镍、拉丝、喷砂亮银、硬质阳极、本色阳极、无）。注意国内模板常将表处填在 HARDNESS 栏，请正确提取且不要将其报为填写错误。',
        ),
        hardnessInTitleBlock: nullableString(
          '标题栏中填写的热处理或硬度要求（如 HRC58-62），仅在确有硬度数值时填写。',
        ),
        scale: nullableString('比例，如 1:1、1:2、5:1'),
        revision: nullableString('版本号（REV. 栏），如 A、B、01'),
        drawnBy: nullableString('制图/绘图员署名（DRAWN BY 栏）'),
        checkedBy: nullableString('设计/校对署名（CHECKED BY 栏）'),
        approvedBy: nullableString('审核/批准署名（APPROVED BY 栏）'),
        quantity: nullableString('数量（QTY 栏）'),
        projectName: nullableString('项目/设备名称'),
        companyName: nullableString('公司名称'),
        sheetSize: nullableString('图幅大小，如 A4、A3'),
        hasGeneralToleranceTable: { type: 'boolean', description: '标题栏是否包含未注公差表。' },
        hasProjectionSymbol: { type: 'boolean', description: '标题栏是否包含投影视角符号。' },
        titleBlockErrors: {
          type: 'array',
          items: { type: 'string' },
          description:
            '仅记录真正的标题栏填错（错别字、文字串行重叠）；严禁把 HARDNESS 栏填表处或 CHECKED/APPROVED 留空记为错误！无错误返回空数组。',
        },
        titleBlockBox: boundingBoxJsonSchema,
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
      type: 'array',
      items: { type: 'string' },
      description: '图面技术要求/注意事项原文列表。',
    },
    hardnessInNotes: nullableString('图面技术注释中的硬度要求原文（如优力胶 邵氏90A），无则为 null。'),
    notesAnalysis: {
      type: 'object',
      properties: {
        hasNotesBlock: { type: 'boolean', description: '图面是否存在技术要求/注意事项文字块。' },
        hasSurfaceRoughnessNote: { type: 'boolean', description: '图面是否标注了未注表面粗糙度。' },
        surfaceRoughnessValue: nullableString('未注表面粗糙度值'),
        hasChamferOrDeburrNote: { type: 'boolean', description: '注释中是否包含未注倒角/清角/去毛刺说明。' },
        missingNotes: {
          type: 'array',
          items: { type: 'string' },
          description: '缺失的必要工艺注释（无则返回空数组）。',
        },
        notesBox: boundingBoxJsonSchema,
        roughnessBox: boundingBoxJsonSchema,
      },
      required: ['hasNotesBlock', 'hasSurfaceRoughnessNote', 'hasChamferOrDeburrNote', 'missingNotes'],
    },
    viewsAnalysis: {
      type: 'object',
      properties: {
        viewCount: { type: 'integer', description: '正交投影视图总数（不含3D轴测图）。' },
        hasThreeViews: { type: 'boolean', description: '是否具备完整表达被加工要素的视图。' },
        projectionMethod: { type: 'string', description: '投影方式，如 第一角投影 / 第三角投影（两者均合法）。' },
        missingViews: { type: 'array', items: { type: 'string' } },
        viewIssues: { type: 'array', items: { type: 'string' } },
        missingViewRegionBox: boundingBoxJsonSchema,
        detectedViews: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              description: { type: 'string' },
              box: boundingBoxJsonSchema,
            },
            required: ['name', 'description'],
          },
        },
      },
      required: ['viewCount', 'hasThreeViews', 'projectionMethod', 'missingViews', 'viewIssues', 'detectedViews'],
    },
    envelopeDimensions: {
      type: 'object',
      properties: {
        isComplete: { type: 'boolean' },
        length: nullableString('最大长度'),
        width: nullableString('最大宽度'),
        height: nullableString('最大高度/厚度'),
        outerDiameter: nullableString('车床回转体最大外径'),
        summary: { type: 'string' },
        missingDimensions: { type: 'array', items: { type: 'string' } },
        dimensionBoxes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              box: boundingBoxJsonSchema,
            },
            required: ['label', 'box'],
          },
        },
      },
      required: ['isComplete', 'length', 'width', 'height', 'summary', 'missingDimensions', 'dimensionBoxes'],
    },
    centerlineAnalysis: {
      type: 'object',
      properties: {
        dimensioningStyle: {
          type: 'string',
          enum: ['chain_or_coordinate', 'symmetric', 'mixed'],
        },
        hasSymmetricalDimensionedView: { type: 'boolean' },
        symmetricalViewsHaveCenterline: { type: 'boolean' },
        viewCenterlineChecks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              viewName: { type: 'string' },
              hasHolesInView: { type: 'boolean' },
              allHolesHaveCenterlineInView: { type: 'boolean' },
              missingNote: nullableString(),
              box: boundingBoxJsonSchema,
            },
            required: ['viewName', 'hasHolesInView', 'allHolesHaveCenterlineInView'],
          },
        },
        allHolesHaveCenterline: { type: 'boolean' },
        missingSymmetryDetails: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              issueType: { type: 'string' },
              description: { type: 'string' },
              box: boundingBoxJsonSchema,
            },
            required: ['issueType', 'description'],
          },
        },
        missingHoleCenterlineDetails: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              issueType: { type: 'string' },
              description: { type: 'string' },
              box: boundingBoxJsonSchema,
            },
            required: ['issueType', 'description'],
          },
        },
        summary: { type: 'string' },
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
      type: 'array',
      items: {
        type: 'object',
        properties: {
          defectType: {
            type: 'string',
            enum: ['missing_dimension', 'wrong_dimension', 'missing_tolerance', 'conflict_dimension'],
          },
          description: { type: 'string' },
          suggestion: { type: 'string' },
          severity: { type: 'string', enum: ['fail', 'warning'] },
          box: boundingBoxJsonSchema,
        },
        required: ['defectType', 'description', 'suggestion', 'severity'],
      },
    },
    sheetMetalThickness: {
      type: 'object',
      properties: {
        hasThicknessAnnotation: { type: 'boolean' },
        thicknessValue: nullableString(),
        locationDescription: nullableString(),
        box: boundingBoxJsonSchema,
      },
      required: ['hasThicknessAnnotation', 'thicknessValue'],
    },
    dowelPinHoles: {
      type: 'object',
      properties: {
        hasPinHoles: { type: 'boolean' },
        summary: { type: 'string' },
        holes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              callout: { type: 'string' },
              holeShape: { type: 'string', enum: ['round', 'slotted', 'mixed'] },
              nominalDiameter: nullableString(),
              expectedCount: { type: 'integer' },
              symbolMarkedCount: { type: 'integer' },
              hasPinSymbol: { type: 'boolean' },
              pinSymbolDescription: { type: 'string' },
              hasDiameterTolerance: { type: 'boolean' },
              diameterToleranceText: nullableString(),
              hasPositionTolerance: { type: 'boolean' },
              positionToleranceText: nullableString(),
              notes: { type: 'string' },
              box: boundingBoxJsonSchema,
              missingSymbolBox: boundingBoxJsonSchema,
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
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ruleId: { type: 'string' },
          status: { type: 'string', enum: ['pass', 'fail', 'warning', 'na'] },
          summary: { type: 'string' },
          detail: { type: 'string' },
          evidence: { type: 'string' },
          suggestion: nullableString(),
          box: boundingBoxJsonSchema,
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

export function buildAuditSystemInstruction(): string {
  return `你是资深机械设计审图工程师，严格按照以下企业审图标准提取工程图信息并查漏查错（结论务必简洁精准、杜绝误报）：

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
   - **尺寸链标注方式**（首尾相接的链式尺寸）以及**单边零点坐标标注方式**（从基准边 0 起步标注）下的视图，**不需要绘制对称中心线**！此类视图必须设 dimensioningStyle = "chain_or_coordinate"、hasSymmetricalDimensionedView = false、symmetricalViewsHaveCenterline = true（算绿区）！
   - 仅当视图明确采用**对称标注方式**（以中心对称轴向两侧对称标尺寸）却没有对称中心线时，才判为红区。

6. **销孔范围限定（钣金无销孔 + 仅限 Ø2/Ø3/Ø4/Ø5/Ø6/Ø8/Ø10）**：
   - **钣金类零件不存在有销孔**：若零件属于钣金件（sheet_metal，折弯件/薄板件），**一律不判定销孔**，dowelPinHoles.hasPinHoles 必须为 false，holes 必须为 []！
   - **严格白名单**：定位销孔公称直径**只有 Ø2、Ø3、Ø4、Ø5、Ø6、Ø8、Ø10 这 7 种**（含 .0 如 Ø3.0、Ø4.0、Ø6.0）！**除开这 7 种直径之外的所有圆孔或腰型孔（例如 Ø3.4、Ø3.3、Ø4.5、Ø5.5、Ø5.8、Ø6.6、Ø9、Ø12 等普通螺丝过孔、腰型调整槽、沉头孔、螺纹底孔）一律不是销孔，严禁填入 dowelPinHoles.holes 或报缺销钉符号！**
   - 同类销孔（含同径圆形+腰型销孔）X/Y 方向可以只标注一个尺寸，不算漏标。仅核验该组至少有一处销钉符号（黑白四象限符号）以及孔径公差（如 +0.01/0、H7）。

7. **所有视图的孔中心线（宁缺毋滥，严禁对过小小孔误报！）**：
   - 对于大尺寸零件上的微小圆孔，整图缩放后十字中心线与圆孔会糊成小黑点，切勿因看不清而瞎猜缺中心线（后端已配备精确 PDF 矢量几何校验器核查圆孔十字中心线）。
   - 仅当某个孔在画面上**清晰可辨**且明显为空心空白圆（无十字交叉）或明确缺少虚线孔轴向中心线时，才记入 missingHoleCenterlineDetails；若孔太小看不清或能看到十字线，一律设 allHolesHaveCenterlineInView = true！

8. **钣金板厚与图面注释**：
   - 钣金件必须有板厚标注（如 T=2mm）；检查技术要求注释块。**表面粗糙度不做审图要求**，严禁因缺少表面粗糙度而报错或写入 dimensionDefects / missingNotes。
   - 所有坐标框 box 使用 [ymin, xmin, ymax, xmax]（0~1000 归一化整数坐标），尽量精准框选整页图中的问题区域。`;
}

export function buildAuditUserPrompt(params: {
  fileName: string;
  partCategory: PartCategory;
  auditMode?: AuditMode;
  enabledCustomRules: CustomAuditRule[];
  coreModuleConfigs?: CoreModuleConfig[];
}): string {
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

  const modeHint =
    params.auditMode === 'strict'
      ? '当前模式：高级审核（请更细致核对视图、尺寸矛盾、公差及技术注释）。'
      : '当前模式：标准审核（聚焦关键漏项与红区问题，避免过度吹毛求疵）。';

  return `请按上述 8 条企业审图规则审核图纸「${params.fileName}」。
${categoryHint}
${modeHint}${coreGuidanceBlock}${customRuleBlock}
请仔细识别所有正交视图（含主视图下方/侧方的薄板轮廓视图）、标题栏信息、材质表处/硬度、包络尺寸、销孔及清晰可见的中心线，返回严格符合 JSON Schema 的结构化 JSON。`;
}

function sanitizeBox(raw: unknown): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((n) => Math.round(Number(n)));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [y1, x1, y2, x2] = nums.map((n) => Math.max(0, Math.min(1000, n)));
  if (y2 <= y1 || x2 <= x1) return null;
  return [y1, x1, y2, x2];
}

export function normalizeExtraction(raw: any): DrawingExtractionResult {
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
