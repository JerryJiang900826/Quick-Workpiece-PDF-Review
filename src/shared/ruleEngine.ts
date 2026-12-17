import {
  AuditCheckItem,
  AuditHighlight,
  AuditMode,
  AuditPluginContext,
  AuditReport,
  AuditRulePlugin,
  AuditStatus,
  BoundingBox2D,
  CoreModuleConfig,
  CustomAuditRule,
  DefectCategory,
  DrawingExtractionResult,
  MaterialRule,
  PART_CATEGORY_LABELS,
  PartCategory,
  ResolvedPartCategory,
  TitleBlockFieldIssue,
} from './auditTypes';

export const DEFAULT_MATERIAL_RULES: MaterialRule[] = [
  {
    id: 'mat-s45c',
    materialCode: 'S45C',
    aliases: ['S45C', '45#', '45号钢', '45钢', 'C45', '1045'],
    surfaceTreatmentMode: 'restricted',
    allowedSurfaceTreatments: ['镀铬', '镀镍'],
    allowBlankSurfaceTreatment: false,
    hardnessLocation: 'none',
    hardnessHint: '常规调质或表面防锈处理即可，无强制硬度要求',
    notes: 'S45C 仅允许镀铬（含镀硬铬、装饰铬）或镀镍（含化学镀镍、电镀镍）',
  },
  {
    id: 'mat-a6061',
    materialCode: 'A6061',
    aliases: ['A6061', '6061', 'AL6061', '6061-T6', '6061T6', 'A6061-T6', 'AL6061-T6'],
    surfaceTreatmentMode: 'restricted',
    allowedSurfaceTreatments: ['喷砂亮银', '硬质阳极', '本色阳极'],
    allowBlankSurfaceTreatment: false,
    hardnessLocation: 'none',
    hardnessHint: '铝合金件无热处理硬度强制标注要求',
    notes: 'A6061 仅允许喷砂亮银、硬质阳极（硬质氧化）或本色阳极（本色氧化）',
  },
  {
    id: 'mat-sus304',
    materialCode: 'SUS304/SUS316',
    aliases: ['SUS304/SUS316', 'SUS304', 'SUS316', '304', '316', '304不锈钢', '316不锈钢', '06Cr19Ni10', 'SS304', 'SS316'],
    surfaceTreatmentMode: 'restricted',
    allowedSurfaceTreatments: ['拉丝', '钝化'],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'forbidden',
    hardnessHint: '强制不可有硬度要求',
    notes: 'SUS304/SUS316 仅允许拉丝、钝化或不填（标注“无”/留空），且不可有硬度要求',
  },
  {
    id: 'mat-skd11',
    materialCode: 'SKD11',
    aliases: ['SKD11', 'Cr12MoV', 'D2', 'SKD-11'],
    surfaceTreatmentMode: 'any',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'title_block',
    hardnessHint: '标题栏须标注淬火硬度（如 HRC58~62）',
    notes: '模具钢 SKD11 标题栏必须注明硬度要求',
  },
  {
    id: 'mat-suj',
    materialCode: 'SUJ',
    aliases: ['SUJ', 'SUJ2', 'SUJ-2', 'GCr15', '52100'],
    surfaceTreatmentMode: 'any',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'title_block',
    hardnessHint: '标题栏须标注硬度（如 HRC58~62）',
    notes: '轴承钢 SUJ / SUJ2 标题栏必须注明硬度要求',
  },
  {
    id: 'mat-pu',
    materialCode: '优力胶',
    aliases: ['优力胶', '聚氨酯', 'PU', 'URETHANE', 'PU胶', '聚氨酯胶'],
    surfaceTreatmentMode: 'any',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'drawing_notes',
    hardnessHint: '图面注释须标注邵氏硬度（如 90A）',
    notes: '优力胶必须在图面注释中注明硬度要求',
  },
  {
    id: 'mat-pom',
    materialCode: 'POM',
    aliases: ['POM', '塑钢', '赛钢', '聚甲醛', 'DELRIN', 'POM-C', 'POM-H'],
    surfaceTreatmentMode: 'forbidden',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'forbidden',
    hardnessHint: '标题栏强制不可有硬度要求',
    notes: 'POM（塑钢）标题栏强制不可有表处，且不可有硬度要求',
  },
  // V2.0.0 新增材质：具体表处/硬度要求尚待管理员在「管理后台」中设置，设置前按「不限制」处理，不产生误报。
  {
    id: 'mat-spcc',
    materialCode: 'SPCC',
    aliases: ['SPCC'],
    surfaceTreatmentMode: 'any',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'none',
    hardnessHint: '待管理员设置',
    notes: 'SPCC：表面处理与硬度要求待管理员设置，设置前按不限制处理',
    pendingSetup: true,
  },
  {
    id: 'mat-a7075',
    materialCode: 'A7075',
    aliases: ['A7075', '7075', 'AL7075'],
    surfaceTreatmentMode: 'any',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'none',
    hardnessHint: '待管理员设置',
    notes: 'A7075：表面处理与硬度要求待管理员设置，设置前按不限制处理',
    pendingSetup: true,
  },
  {
    id: 'mat-galvanized',
    materialCode: '镀锌板',
    aliases: ['镀锌板'],
    surfaceTreatmentMode: 'any',
    allowedSurfaceTreatments: [],
    allowBlankSurfaceTreatment: true,
    hardnessLocation: 'none',
    hardnessHint: '待管理员设置',
    notes: '镀锌板：表面处理与硬度要求待管理员设置，设置前按不限制处理',
    pendingSetup: true,
  },
];

/**
 * Normalize/migrate stored material rules so older custom text like "标题栏强制不可有表处"
 * or "强制不可有硬度要求" or slash-separated items ("拉丝/钝化") work cleanly with the dropdown modes.
 */
export function normalizeMaterialRule(rule: MaterialRule): MaterialRule {
  const splitTokens = (list: string[]): string[] =>
    list
      .flatMap((item) => String(item || '').split(/[,，、;；\/\n]+/))
      .map((s) => s.trim())
      .filter(Boolean);

  const rawSurfaces = Array.isArray(rule.allowedSurfaceTreatments) ? rule.allowedSurfaceTreatments : [];
  const hasForbiddenSurfaceText = rawSurfaces.some((s) =>
    /(不可有表处|禁止表处|不允许表处|无表处|不得有表处)/.test(s),
  );
  const cleanedSurfaces = hasForbiddenSurfaceText ? [] : splitTokens(rawSurfaces);

  const surfaceTreatmentMode =
    rule.surfaceTreatmentMode ||
    (hasForbiddenSurfaceText
      ? 'forbidden'
      : cleanedSurfaces.length > 0
        ? 'restricted'
        : 'any');

  const hasForbiddenHardnessText = /(不可有硬度|禁止.*硬度|不得有硬度|不能有硬度)/.test(
    `${rule.hardnessHint || ''} ${rule.notes || ''}`,
  );
  const hardnessLocation =
    rule.hardnessLocation === 'forbidden' ||
    (rule.hardnessLocation === 'none' && hasForbiddenHardnessText)
      ? 'forbidden'
      : rule.hardnessLocation || 'none';

  const rawAliases = Array.isArray(rule.aliases) ? rule.aliases : [rule.materialCode];
  const expandedAliases = Array.from(
    new Set([
      rule.materialCode.trim(),
      ...rawAliases.map((a) => a.trim()).filter(Boolean),
      ...splitTokens(rawAliases),
      ...splitTokens([rule.materialCode]),
    ]),
  ).filter(Boolean);

  return {
    ...rule,
    aliases: expandedAliases,
    surfaceTreatmentMode,
    allowedSurfaceTreatments: surfaceTreatmentMode === 'restricted' ? cleanedSurfaces : [],
    allowBlankSurfaceTreatment:
      surfaceTreatmentMode === 'forbidden' ? true : Boolean(rule.allowBlankSurfaceTreatment),
    hardnessLocation,
  };
}

export function normalizeMaterialRules(rules: MaterialRule[]): MaterialRule[] {
  return rules.map(normalizeMaterialRule);
}

export const DEFAULT_CORE_MODULE_CONFIGS: CoreModuleConfig[] = [
  {
    id: 'core-title-block',
    ruleCode: 'R1',
    name: '标题栏完整与签名',
    description: '核验图号、材质、表处、比例及签名（设计/审核/制图任一有签名即绿区）；版本号留空不算红区。',
    applicableCategories: ['lathe', 'cnc', 'sheet_metal'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
  {
    id: 'core-material-finish',
    ruleCode: 'R2',
    name: '材质与表处/硬度',
    description: '依据「材质工艺规范」校验材质牌号、允许/禁止表面处理以及强制必含/不可有硬度要求。',
    applicableCategories: ['lathe', 'cnc', 'sheet_metal'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
  {
    id: 'core-views-envelope',
    ruleCode: 'R3',
    name: '视图表达与最大包络尺寸',
    description: '核验外形最大包络尺寸（长×宽×高，车床件为最大外径×总长）；视图数量不限且缺视图不判红区，允许单视图无标注。',
    applicableCategories: ['lathe', 'cnc', 'sheet_metal'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
  {
    id: 'core-sheet-metal-thickness',
    ruleCode: 'R4',
    name: '钣金件板厚标注',
    description: '仅针对钣金件核验是否标注板厚（如 T=2mm）。',
    applicableCategories: ['sheet_metal'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
  {
    id: 'core-dowel-pin-holes',
    ruleCode: 'R5',
    name: '销孔符号与公差',
    description: '仅限 Ø2/Ø3/Ø4/Ø5/Ø6/Ø8/Ø10 计为销孔；同类同径圆形与腰型销孔一处标注算绿区；钣金类零件不存在销孔。',
    applicableCategories: ['lathe', 'cnc'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
  {
    id: 'core-centerline',
    ruleCode: 'R6',
    name: '中心线规范',
    description: '核验对称标注视图中心线（尺寸链/坐标标注无需对称中心线）及所有视图孔中心线（PDF矢量核验）。',
    applicableCategories: ['lathe', 'cnc', 'sheet_metal'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
  {
    id: 'core-notes-defects',
    ruleCode: 'R7',
    name: '工艺注释与明显标错',
    description: '检查技术要求注释块及明显尺寸矛盾/标错；表面粗糙度不做审图要求，允许非重点孔定位尺寸漏标。',
    applicableCategories: ['lathe', 'cnc', 'sheet_metal'],
    severity: 'fail',
    enabled: true,
    customGuidance: '',
  },
];

export function mergeCoreModuleConfigs(stored?: CoreModuleConfig[] | null): CoreModuleConfig[] {
  if (!Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_CORE_MODULE_CONFIGS.map((m) => ({
      ...m,
      applicableCategories: [...m.applicableCategories],
    }));
  }
  const byId = new Map(stored.map((m) => [m.id, m]));
  return DEFAULT_CORE_MODULE_CONFIGS.map((def) => {
    const saved = byId.get(def.id);
    if (!saved) {
      return { ...def, applicableCategories: [...def.applicableCategories] };
    }
    const validCats = Array.isArray(saved.applicableCategories)
      ? saved.applicableCategories.filter((c): c is ResolvedPartCategory =>
          c === 'lathe' || c === 'cnc' || c === 'sheet_metal',
        )
      : def.applicableCategories;
    return {
      ...def,
      name: typeof saved.name === 'string' && saved.name.trim() ? saved.name.trim() : def.name,
      description:
        typeof saved.description === 'string' && saved.description.trim()
          ? saved.description.trim()
          : def.description,
      applicableCategories: validCats,
      severity: saved.severity === 'warning' ? 'warning' : 'fail',
      enabled: saved.enabled !== false,
      customGuidance: typeof saved.customGuidance === 'string' ? saved.customGuidance : '',
    };
  });
}

export const DEFAULT_CUSTOM_RULES: CustomAuditRule[] = [
  {
    id: 'ext-thread-spec',
    code: 'EXT-01',
    name: '螺纹规格与深度标注检查',
    description: '同类螺纹孔/外螺纹有一处标明规格（如 M4/M2.5）及深度/贯穿即算绿区。',
    promptInstruction:
      '扫描图面中所有螺纹特征（如 M2.5、M4、M6）。若无螺纹输出 na；同类螺纹只要有一处同时标明规格和深度/贯穿即 pass，否则报 fail。',
    applicableCategories: ['lathe', 'cnc'],
    severity: 'fail',
    enabled: false,
    isBuiltInExtension: true,
  },
  {
    id: 'ext-gdt-datum',
    code: 'EXT-02',
    name: '形位公差与基准符号核验',
    description: '检查平行度、垂直度、同轴度等形位公差是否配套标明了对应基准符号（A/B/C）。',
    promptInstruction:
      '检查图面中是否存在形位公差框格。若不存在输出 na；若存在，检查引用的基准字母是否均已标出基准符号，缺失则报 fail。',
    applicableCategories: ['lathe', 'cnc', 'sheet_metal'],
    severity: 'fail',
    enabled: false,
    isBuiltInExtension: true,
  },
  {
    id: 'ext-bend-radius',
    code: 'EXT-03',
    name: '钣金折弯内R标注检查',
    description: '核验钣金折弯处是否标明内圆角半径（如 R0.7/R1.0）。',
    promptInstruction:
      '对钣金折弯件检查折弯拐角处是否有一处标注内圆角半径（R值）。若无折弯输出 na；缺失则报 warning。',
    applicableCategories: ['sheet_metal'],
    severity: 'warning',
    enabled: false,
    isBuiltInExtension: true,
  },
];

const FALLBACK_BOXES = {
  titleBlock: [785, 600, 985, 990] as BoundingBox2D,
  notesBlock: [740, 25, 965, 360] as BoundingBox2D,
  roughnessCorner: [45, 860, 125, 975] as BoundingBox2D,
  sheetThicknessZone: [705, 610, 780, 770] as BoundingBox2D,
  viewsMissingZone: [130, 520, 620, 880] as BoundingBox2D,
  mainViewZone: [130, 140, 640, 760] as BoundingBox2D,
};

function isEmptyValue(val: string | null | undefined): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return /^[-—–_\/\\.\s]+$/.test(trimmed);
}

function isExplicitNoneSurface(val: string | null | undefined): boolean {
  if (isEmptyValue(val)) return true;
  const normalized = (val ?? '').trim().toLowerCase();
  return ['无', '不填', '不处理', '不做处理', '本色无处理', 'none', 'n/a', 'na', 'nil'].includes(normalized);
}

function normalizeToken(str: string): string {
  return str.toUpperCase().replace(/[\s\-_()（）]/g, '');
}

export function matchMaterialRule(
  materialText: string | null | undefined,
  rules: MaterialRule[],
): MaterialRule | null {
  if (isEmptyValue(materialText)) return null;
  const target = normalizeToken(materialText ?? '');

  for (const rule of rules) {
    const candidates = [rule.materialCode, ...rule.aliases].map(normalizeToken).filter(Boolean);
    if (candidates.some((c) => c === target)) {
      return rule;
    }
  }
  const flattened: { rule: MaterialRule; token: string }[] = [];
  for (const rule of rules) {
    for (const alias of [rule.materialCode, ...rule.aliases]) {
      const t = normalizeToken(alias);
      if (t.length >= 2) flattened.push({ rule, token: t });
    }
  }
  flattened.sort((a, b) => b.token.length - a.token.length);
  for (const entry of flattened) {
    if (target.includes(entry.token) || entry.token.includes(target)) {
      return entry.rule;
    }
  }
  return null;
}

const SURFACE_SYNONYMS: Record<string, string[]> = {
  镀铬: ['镀铬', '镀硬铬', '硬铬', '装饰铬', '镀黑铬', '镀亮铬', '镀白铬', '硬质镀铬', 'CR'],
  镀镍: ['镀镍', '化学镀镍', '电镀镍', '镀亮镍', '镀黑镍', '无电解镀镍', '化学镍', 'NI'],
  喷砂亮银: ['喷砂亮银', '喷砂阳极亮银', '喷砂本色', '喷砂亮银阳极', '喷砂氧化亮银', '喷砂银白', '喷砂本色阳极'],
  硬质阳极: ['硬质阳极', '硬质氧化', '硬质阳极氧化', '硬阳', '硬氧', '本色硬质阳极', '黑色硬质阳极'],
  本色阳极: ['本色阳极', '本色氧化', '本色阳极氧化', '本阳', '普通阳极', '白阳', '阳极本色', '阳极氧化本色'],
  拉丝: ['拉丝', '表面拉丝', '不锈钢拉丝', '单向拉丝', '雪花拉丝'],
  钝化: ['钝化', '酸洗钝化', '本色钝化', '化学钝化', '不锈钢钝化', '防锈钝化'],
};

function surfaceMatchesAllowed(actual: string, allowedList: string[]): boolean {
  const normActual = actual.trim().toLowerCase().replace(/\s+/g, '');
  if (!normActual) return false;

  for (const allowed of allowedList) {
    const normAllowed = allowed.trim().toLowerCase().replace(/\s+/g, '');
    if (!normAllowed) continue;
    if (normActual.includes(normAllowed) || normAllowed.includes(normActual)) {
      return true;
    }
    const synonyms = SURFACE_SYNONYMS[allowed.trim()];
    if (synonyms) {
      for (const syn of synonyms) {
        const normSyn = syn.toLowerCase().replace(/\s+/g, '');
        if (normActual.includes(normSyn)) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasValidHardnessText(text: string | null | undefined): boolean {
  if (isEmptyValue(text)) return false;
  const s = (text ?? '').trim();
  return /(hrc|hrb|hv|hb|hs|shore|邵氏|肖氏|硬度|\d+\s*[ad]\b|\d+\s*度)/i.test(s);
}

function isValidBox(box: BoundingBox2D | null | undefined): box is BoundingBox2D {
  if (!Array.isArray(box) || box.length !== 4) return false;
  const [y1, x1, y2, x2] = box;
  return (
    box.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1000) &&
    y2 > y1 &&
    x2 > x1
  );
}

function validateScaleFormat(scale: string | null | undefined): boolean {
  if (isEmptyValue(scale)) return false;
  return /^\s*\d+(\.\d+)?\s*[:：\/]\s*\d+(\.\d+)?\s*$/.test(scale!.trim());
}

/** Rule 1: 设计(校对)、审核、制图 任意有一个签名即算绿区 */
function hasAnyTitleSignature(tb: DrawingExtractionResult['titleBlock']): boolean {
  return !isEmptyValue(tb.drawnBy) || !isEmptyValue(tb.checkedBy) || !isEmptyValue(tb.approvedBy);
}

/** Filter out false template complaints about HARDNESS cell containing surface finish */
function filterRealTitleErrors(errors: string[] | undefined): string[] {
  if (!Array.isArray(errors)) return [];
  return errors
    .map((e) => e.trim())
    .filter((e) => {
      if (!e) return false;
      if (/HARDNESS.*(表面处理|表处|镀|拉丝|阳极|无)/i.test(e)) return false;
      if (/(CHECKED BY|APPROVED BY|校对|审核).*(为空|未签|漏签|未填)/i.test(e)) return false;
      if (/(REV|版本).*(为空|缺失|未填|丢失)/i.test(e)) return false;
      return true;
    });
}

function computeTitleBlockFieldIssues(
  fileName: string,
  extraction: DrawingExtractionResult,
  materialRules: MaterialRule[],
): TitleBlockFieldIssue[] {
  const tb = extraction.titleBlock;
  const matchedMat = matchMaterialRule(tb.material, materialRules);
  const allowBlankFinish = matchedMat?.allowBlankSurfaceTreatment ?? false;
  const issues: TitleBlockFieldIssue[] = [];

  // 图号
  if (isEmptyValue(tb.drawingNumber)) {
    issues.push({ fieldKey: 'drawingNumber', label: '图号', status: 'missing', reason: '无图号' });
  } else if (
    !isEmptyValue(tb.topCornerDrawingNumber) &&
    normalizeToken(tb.drawingNumber!) !== normalizeToken(tb.topCornerDrawingNumber!)
  ) {
    issues.push({
      fieldKey: 'drawingNumber',
      label: '图号',
      status: 'error',
      reason: `与左上角图号(${tb.topCornerDrawingNumber})不一致`,
    });
  } else {
    const fileStem = fileName.replace(/\.pdf$/i, '').replace(/_[a-f0-9]{8}$/i, '');
    if (
      fileStem.length >= 6 &&
      /[A-Z0-9-]{5,}/i.test(fileStem) &&
      !normalizeToken(fileStem).includes(normalizeToken(tb.drawingNumber!)) &&
      !normalizeToken(tb.drawingNumber!).includes(normalizeToken(fileStem))
    ) {
      issues.push({
        fieldKey: 'drawingNumber',
        label: '图号',
        status: 'warning',
        reason: `与文件名(${fileStem})不符`,
      });
    } else {
      issues.push({ fieldKey: 'drawingNumber', label: '图号', status: 'ok' });
    }
  }

  // 材质
  if (isEmptyValue(tb.material)) {
    issues.push({ fieldKey: 'material', label: '材质', status: 'missing', reason: '无材质' });
  } else if (!matchedMat) {
    issues.push({ fieldKey: 'material', label: '材质', status: 'warning', reason: '规范库未收录' });
  } else {
    issues.push({ fieldKey: 'material', label: '材质', status: 'ok' });
  }

  // 表处
  const surfaceRaw = tb.surfaceTreatment?.trim() ?? '';
  const surfMode =
    matchedMat?.surfaceTreatmentMode ||
    (matchedMat && matchedMat.allowedSurfaceTreatments.length > 0 ? 'restricted' : 'any');

  if (surfMode === 'forbidden') {
    if (!isExplicitNoneSurface(surfaceRaw)) {
      issues.push({
        fieldKey: 'surfaceTreatment',
        label: '表处',
        status: 'error',
        reason: '强制不可有表处',
      });
    } else {
      issues.push({ fieldKey: 'surfaceTreatment', label: '表处', status: 'ok' });
    }
  } else if (isExplicitNoneSurface(surfaceRaw)) {
    if (allowBlankFinish) {
      issues.push({ fieldKey: 'surfaceTreatment', label: '表处', status: 'ok' });
    } else {
      issues.push({ fieldKey: 'surfaceTreatment', label: '表处', status: 'missing', reason: '无表处' });
    }
  } else if (
    surfMode === 'restricted' &&
    matchedMat &&
    matchedMat.allowedSurfaceTreatments.length > 0 &&
    !surfaceMatchesAllowed(surfaceRaw, matchedMat.allowedSurfaceTreatments)
  ) {
    issues.push({
      fieldKey: 'surfaceTreatment',
      label: '表处',
      status: 'error',
      reason: '材质表处配错',
    });
  } else {
    issues.push({ fieldKey: 'surfaceTreatment', label: '表处', status: 'ok' });
  }

  // 硬度
  if (matchedMat?.hardnessLocation === 'title_block') {
    const combined = [tb.hardnessInTitleBlock, tb.surfaceTreatment, tb.material].filter(Boolean).join(' ');
    if (!hasValidHardnessText(tb.hardnessInTitleBlock) && !hasValidHardnessText(combined)) {
      issues.push({ fieldKey: 'hardnessInTitleBlock', label: '标题栏硬度', status: 'missing', reason: '无硬度' });
    } else {
      issues.push({ fieldKey: 'hardnessInTitleBlock', label: '标题栏硬度', status: 'ok' });
    }
  } else if (matchedMat?.hardnessLocation === 'forbidden') {
    if (hasValidHardnessText(tb.hardnessInTitleBlock)) {
      issues.push({
        fieldKey: 'hardnessInTitleBlock',
        label: '标题栏硬度',
        status: 'error',
        reason: '强制不可有硬度',
      });
    } else {
      issues.push({ fieldKey: 'hardnessInTitleBlock', label: '标题栏硬度', status: 'ok' });
    }
  } else {
    issues.push({ fieldKey: 'hardnessInTitleBlock', label: '标题栏硬度', status: 'ok' });
  }

  // 比例
  if (isEmptyValue(tb.scale)) {
    issues.push({ fieldKey: 'scale', label: '比例', status: 'missing', reason: '无比例' });
  } else if (!validateScaleFormat(tb.scale)) {
    issues.push({ fieldKey: 'scale', label: '比例', status: 'error', reason: '比例格式错' });
  } else {
    issues.push({ fieldKey: 'scale', label: '比例', status: 'ok' });
  }

  // 版本（版本号丢失不算红区）
  issues.push({ fieldKey: 'revision', label: '版本', status: 'ok' });

  // 签名（制图/设计/审核任一有签名即为绿区）
  const signed = hasAnyTitleSignature(tb);
  issues.push({
    fieldKey: 'drawnBy',
    label: '制图/设计/审核签名',
    status: signed ? 'ok' : 'missing',
    reason: signed ? undefined : '无签名',
  });

  return issues;
}

/**
 * R1 标题栏信息核验（设计/审核/制图任一有签名算绿区；版本号丢失不算红区）
 */
const titleBlockPlugin: AuditRulePlugin = {
  id: 'core-title-block',
  ruleCode: 'R1',
  name: '标题栏信息',
  category: 'title_block',
  evaluate: ({ fileName, extraction, materialRules }) => {
    const tb = extraction.titleBlock;
    const matchedMat = matchMaterialRule(tb.material, materialRules);
    const allowBlankFinish =
      matchedMat?.surfaceTreatmentMode === 'forbidden' ||
      (matchedMat?.allowBlankSurfaceTreatment ?? false);

    const missingLabels: string[] = [];
    const errorMessages: string[] = [];

    if (isEmptyValue(tb.drawingNumber)) missingLabels.push('无图号');
    if (isEmptyValue(tb.material)) missingLabels.push('无材质');
    if (isExplicitNoneSurface(tb.surfaceTreatment) && !allowBlankFinish) {
      missingLabels.push('无表处');
    }
    if (isEmptyValue(tb.scale)) {
      missingLabels.push('无比例');
    } else if (!validateScaleFormat(tb.scale)) {
      errorMessages.push(`比例格式错(${tb.scale})`);
    }
    // 版本号丢失不算红区，不计入 missingLabels

    // 规则1：制图、校对/设计、审核 任一签名即通过
    if (!hasAnyTitleSignature(tb)) {
      missingLabels.push('无签名');
    }

    // 图号前后一致性
    if (
      !isEmptyValue(tb.drawingNumber) &&
      !isEmptyValue(tb.topCornerDrawingNumber) &&
      normalizeToken(tb.drawingNumber!) !== normalizeToken(tb.topCornerDrawingNumber!)
    ) {
      errorMessages.push(`图号不一致(${tb.drawingNumber} ≠ ${tb.topCornerDrawingNumber})`);
    }

    const fileStem = fileName.replace(/\.pdf$/i, '').replace(/_[a-f0-9]{8}$/i, '');
    if (
      !isEmptyValue(tb.drawingNumber) &&
      fileStem.length >= 6 &&
      /[A-Z0-9-]{5,}/i.test(fileStem) &&
      !normalizeToken(fileStem).includes(normalizeToken(tb.drawingNumber!)) &&
      !normalizeToken(tb.drawingNumber!).includes(normalizeToken(fileStem))
    ) {
      errorMessages.push(`图号与文件名(${fileStem})不符`);
    }

    for (const err of filterRealTitleErrors(tb.titleBlockErrors)) {
      errorMessages.push(err);
    }

    const status: AuditStatus =
      missingLabels.length === 0 && errorMessages.length === 0 ? 'pass' : 'fail';
    const defectCategory: DefectCategory | undefined =
      missingLabels.length > 0 ? '缺信息' : errorMessages.length > 0 ? '标注错误' : undefined;

    const box = isValidBox(tb.titleBlockBox) ? tb.titleBlockBox : FALLBACK_BOXES.titleBlock;
    const shortIssues = [...missingLabels, ...errorMessages].join('、');

    const signers = [tb.drawnBy, tb.checkedBy, tb.approvedBy].filter((s) => !isEmptyValue(s));

    return {
      id: 'core-title-block',
      ruleCode: 'R1',
      category: 'title_block',
      defectCategory,
      title: '标题栏信息',
      status,
      summary:
        status === 'pass'
          ? `绿区：图号、材质、表处、比例及签名(${signers[0]})齐全`
          : `${defectCategory}：${shortIssues}`,
      details: [
        `图号：${tb.drawingNumber || '缺'} · 材质：${tb.material || '缺'} · 表处：${tb.surfaceTreatment || (allowBlankFinish ? '无(允许)' : '缺')}`,
        `比例：${tb.scale || '缺'} · 版本：${tb.revision || '无(不限)'} · 签名：${signers.join(' / ') || '无签名'}`,
      ],
      extractedValue: tb.drawingNumber || '无图号',
      suggestion: status === 'fail' ? `补全/修正标题栏：${shortIssues}` : undefined,
      highlights: [
        {
          id: 'hl-r1',
          label: status === 'pass' ? '标题栏齐全' : shortIssues,
          defectTag: defectCategory,
          box,
          status,
          isEstimatedRegion: !isValidBox(tb.titleBlockBox),
        },
      ],
    };
  },
};

/**
 * R2 材质与表处 / 硬度匹配（简洁分类：「材质表处配错」「材质硬度配错」「缺信息」）
 */
const materialFinishPlugin: AuditRulePlugin = {
  id: 'core-material-finish',
  ruleCode: 'R2',
  name: '材质与表处/硬度',
  category: 'material_finish',
  evaluate: ({ extraction, materialRules }) => {
    const tb = extraction.titleBlock;
    const materialRaw = tb.material?.trim() ?? '';
    const surfaceRaw = tb.surfaceTreatment?.trim() ?? '';
    const titleHardness = tb.hardnessInTitleBlock?.trim() ?? '';
    const notesHardness = extraction.hardnessInNotes?.trim() ?? '';
    const allNotesText = (extraction.drawingNotes ?? []).join('；');

    const titleBox = isValidBox(tb.titleBlockBox) ? tb.titleBlockBox : FALLBACK_BOXES.titleBlock;
    const notesBox = isValidBox(extraction.notesAnalysis?.notesBox)
      ? extraction.notesAnalysis.notesBox
      : FALLBACK_BOXES.notesBlock;

    if (isEmptyValue(materialRaw)) {
      return {
        id: 'core-material-finish',
        ruleCode: 'R2',
        category: 'material_finish',
        defectCategory: '缺信息',
        title: '材质与表处/硬度',
        status: 'fail',
        summary: '缺信息：无材质，无法核验表处与硬度',
        details: ['标题栏 MATERIAL 为空'],
        suggestion: '补充材质牌号',
        highlights: [
          {
            id: 'hl-r2-mat',
            label: '无材质',
            defectTag: '缺信息',
            box: titleBox,
            status: 'fail',
            isEstimatedRegion: !isValidBox(tb.titleBlockBox),
          },
        ],
      };
    }

    const matchedRule = matchMaterialRule(materialRaw, materialRules);
    if (!matchedRule) {
      return {
        id: 'core-material-finish',
        ruleCode: 'R2',
        category: 'material_finish',
        defectCategory: '缺信息',
        title: '材质与表处/硬度',
        status: 'warning',
        summary: `未收录材质「${materialRaw}」，请复核表处(${surfaceRaw || '无'})`,
        details: [`材质：${materialRaw} · 表处：${surfaceRaw || '无'}`],
        extractedValue: `${materialRaw} / ${surfaceRaw || '无'}`,
        suggestion: '可在「材质工艺规范」中新增该材质规则',
        highlights: [
          {
            id: 'hl-r2-unk',
            label: `未收录材质 ${materialRaw}`,
            defectTag: '需复核',
            box: titleBox,
            status: 'warning',
            isEstimatedRegion: !isValidBox(tb.titleBlockBox),
          },
        ],
      };
    }

    const issues: string[] = [];
    const highlights: AuditHighlight[] = [];
    let primaryCat: DefectCategory | undefined;

    const surfMode =
      matchedRule.surfaceTreatmentMode ||
      (matchedRule.allowedSurfaceTreatments.length > 0 ? 'restricted' : 'any');
    const isBlankSurface = isExplicitNoneSurface(surfaceRaw);

    if (surfMode === 'forbidden') {
      if (!isBlankSurface) {
        primaryCat = '材质表处配错';
        issues.push(`${matchedRule.materialCode} 强制不可有表处（当前为「${surfaceRaw}」，须留空或填“无”）`);
        highlights.push({
          id: 'hl-r2-forbid-surf',
          label: `${materialRaw} 禁止表处`,
          defectTag: '材质表处配错',
          box: titleBox,
          status: 'fail',
          isEstimatedRegion: !isValidBox(tb.titleBlockBox),
        });
      }
    } else if (surfMode === 'restricted' && matchedRule.allowedSurfaceTreatments.length > 0) {
      if (isBlankSurface && !matchedRule.allowBlankSurfaceTreatment) {
        primaryCat = '缺信息';
        issues.push(`${matchedRule.materialCode} 无表处（应为：${matchedRule.allowedSurfaceTreatments.join('/')}）`);
        highlights.push({
          id: 'hl-r2-blank',
          label: `${materialRaw} 无表处`,
          defectTag: '缺信息',
          box: titleBox,
          status: 'fail',
          isEstimatedRegion: !isValidBox(tb.titleBlockBox),
        });
      } else if (!isBlankSurface && !surfaceMatchesAllowed(surfaceRaw, matchedRule.allowedSurfaceTreatments)) {
        primaryCat = '材质表处配错';
        const allowDesc = [
          ...matchedRule.allowedSurfaceTreatments,
          ...(matchedRule.allowBlankSurfaceTreatment ? ['不填/无'] : []),
        ].join('/');
        issues.push(`${materialRaw} 配「${surfaceRaw}」（仅允许：${allowDesc}）`);
        highlights.push({
          id: 'hl-r2-surf',
          label: `${materialRaw}×${surfaceRaw} 配错`,
          defectTag: '材质表处配错',
          box: titleBox,
          status: 'fail',
          isEstimatedRegion: !isValidBox(tb.titleBlockBox),
        });
      }
    }

    if (matchedRule.hardnessLocation === 'title_block') {
      const combined = [titleHardness, surfaceRaw, materialRaw].filter(Boolean).join(' ');
      if (!hasValidHardnessText(titleHardness) && !hasValidHardnessText(combined)) {
        primaryCat = primaryCat || '材质硬度配错';
        issues.push(`${matchedRule.materialCode} 标题栏无硬度要求`);
        highlights.push({
          id: 'hl-r2-hrctb',
          label: `${materialRaw} 缺标题栏硬度`,
          defectTag: '材质硬度配错',
          box: titleBox,
          status: 'fail',
          isEstimatedRegion: !isValidBox(tb.titleBlockBox),
        });
      }
    } else if (matchedRule.hardnessLocation === 'drawing_notes') {
      if (!hasValidHardnessText(notesHardness) && !hasValidHardnessText(allNotesText)) {
        primaryCat = primaryCat || '材质硬度配错';
        issues.push(`${matchedRule.materialCode} 图面注释无硬度要求`);
        highlights.push({
          id: 'hl-r2-hrcnote',
          label: `${materialRaw} 缺注释硬度`,
          defectTag: '材质硬度配错',
          box: notesBox,
          status: 'fail',
          isEstimatedRegion: !isValidBox(extraction.notesAnalysis?.notesBox),
        });
      }
    } else if (matchedRule.hardnessLocation === 'forbidden') {
      const foundHardness = hasValidHardnessText(titleHardness)
        ? titleHardness
        : hasValidHardnessText(notesHardness)
          ? notesHardness
          : '';
      if (foundHardness) {
        primaryCat = primaryCat || '材质硬度配错';
        issues.push(`${matchedRule.materialCode} 强制不可有硬度要求（检出「${foundHardness}」）`);
        highlights.push({
          id: 'hl-r2-forbid-hrc',
          label: `${materialRaw} 禁止标注硬度`,
          defectTag: '材质硬度配错',
          box: hasValidHardnessText(titleHardness) ? titleBox : notesBox,
          status: 'fail',
          isEstimatedRegion: !isValidBox(tb.titleBlockBox),
        });
      }
    }

    const status: AuditStatus = issues.length === 0 ? 'pass' : 'fail';
    if (status === 'pass') {
      highlights.push({
        id: 'hl-r2-ok',
        label: `${materialRaw} · ${surfaceRaw || '无表处'}`,
        box: titleBox,
        status: 'pass',
      });
    }

    return {
      id: 'core-material-finish',
      ruleCode: 'R2',
      category: 'material_finish',
      defectCategory: primaryCat,
      title: '材质与表处/硬度',
      status,
      summary:
        status === 'pass'
          ? `绿区：${materialRaw} 与「${surfaceRaw || '无表处'}」匹配`
          : `${primaryCat}：${issues.join('；')}`,
      details: [`规则：${matchedRule.notes}`],
      extractedValue: `${materialRaw} / ${surfaceRaw || '无'}`,
      suggestion: status === 'fail' ? matchedRule.notes : undefined,
      highlights,
    };
  },
};

/**
 * R3 视图表达与最大包络外形尺寸（常规两视图及以上即可，视图能完整表达被加工要素且视图数量不强制要求，缺少视图不算红区；最大包络长宽高不限分布在各视图，允许单视图无任何标注尺寸）
 */
const viewsAndEnvelopePlugin: AuditRulePlugin = {
  id: 'core-views-envelope',
  ruleCode: 'R3',
  name: '视图表达与最大包络尺寸',
  category: 'views_envelope',
  evaluate: ({ resolvedCategory, extraction }) => {
    const va = extraction.viewsAnalysis;
    const env = extraction.envelopeDimensions;

    const errors: string[] = [];
    const highlights: AuditHighlight[] = [];
    let defectCategory: DefectCategory | undefined;

    const detectedCount = Array.isArray(va.detectedViews) ? va.detectedViews.length : 0;
    const effectiveViewCount = Math.max(va.viewCount || 0, detectedCount);

    const hasLength = !isEmptyValue(env.length);
    const hasWidth = !isEmptyValue(env.width);
    const hasHeight = !isEmptyValue(env.height);
    const hasOuterDia = !isEmptyValue(env.outerDiameter);

    let envelopeComplete = false;
    let envelopeLabel = '';
    const missingDims: string[] = [];

    if (resolvedCategory === 'lathe') {
      envelopeComplete = hasLength && (hasOuterDia || (hasWidth && hasHeight));
      envelopeLabel = hasOuterDia
        ? `${env.outerDiameter} × ${env.length || '?'}`
        : `${env.length || '?'} × ${env.width || '?'} × ${env.height || '?'}`;
      if (!hasLength) missingDims.push('总长');
      if (!hasOuterDia && (!hasWidth || !hasHeight)) missingDims.push('最大外径');
    } else {
      envelopeComplete = hasLength && hasWidth && hasHeight;
      envelopeLabel = `${env.length || '?'} × ${env.width || '?'} × ${env.height || '?'}`;
      if (!hasLength) missingDims.push('长');
      if (!hasWidth) missingDims.push('宽');
      if (!hasHeight) missingDims.push('高');
    }

    if (!envelopeComplete) {
      defectCategory = '漏标';
      errors.push(`缺包络尺寸(${missingDims.join('/')})`);
      highlights.push({
        id: 'hl-r3-env',
        label: `缺包络尺寸：${missingDims.join('/')}`,
        defectTag: '漏标',
        box: isValidBox(va.detectedViews[0]?.box)
          ? va.detectedViews[0].box!
          : FALLBACK_BOXES.mainViewZone,
        status: 'fail',
        isEstimatedRegion: !isValidBox(va.detectedViews[0]?.box),
      });
    }

    const status: AuditStatus = errors.length === 0 ? 'pass' : 'fail';

    if (status === 'pass') {
      for (let i = 0; i < (va.detectedViews || []).length; i++) {
        const v = va.detectedViews[i];
        if (isValidBox(v.box)) {
          highlights.push({ id: `hl-r3-v${i}`, label: v.name, box: v.box, status: 'pass' });
        }
      }
    }

    const viewCountNote =
      effectiveViewCount >= 2
        ? `${effectiveViewCount} 视图`
        : effectiveViewCount > 0
          ? `${effectiveViewCount} 视图（视图数量不限，不判红）`
          : '视图不限';

    return {
      id: 'core-views-envelope',
      ruleCode: 'R3',
      category: 'views_envelope',
      defectCategory,
      title: '视图表达与最大包络尺寸',
      status,
      summary:
        status === 'pass'
          ? `绿区：${viewCountNote} · 包络 ${envelopeLabel}`
          : `${defectCategory}：${errors.join('；')}`,
      details: [
        `视图：${va.detectedViews.map((v) => v.name).join(' / ') || `${effectiveViewCount}个`}（常规两视图及以上，能表达被加工要素即可，少视图不判红区）`,
        `最大包络：${envelopeLabel}（允许单视图无标注）`,
      ],
      extractedValue: `${effectiveViewCount}视图 · ${envelopeLabel}`,
      suggestion: status === 'fail' ? `请补齐${errors.join('、')}` : undefined,
      highlights,
    };
  },
};

/**
 * R4 钣金件厚度标注
 */
const sheetMetalThicknessPlugin: AuditRulePlugin = {
  id: 'core-sheet-metal-thickness',
  ruleCode: 'R4',
  name: '钣金件板厚标注',
  category: 'sheet_metal',
  evaluate: ({ resolvedCategory, extraction }) => {
    const smt = extraction.sheetMetalThickness;
    if (resolvedCategory !== 'sheet_metal') {
      return {
        id: 'core-sheet-metal-thickness',
        ruleCode: 'R4',
        category: 'sheet_metal',
        title: '钣金件板厚标注',
        status: 'na',
        summary: `非钣金件（${PART_CATEGORY_LABELS[resolvedCategory]}），不适用`,
        details: [],
        extractedValue: '不适用',
        highlights: [],
      };
    }

    const ok = smt.hasThicknessAnnotation && !isEmptyValue(smt.thicknessValue);
    const status: AuditStatus = ok ? 'pass' : 'fail';
    const box = isValidBox(smt.box) ? smt.box : FALLBACK_BOXES.sheetThicknessZone;

    return {
      id: 'core-sheet-metal-thickness',
      ruleCode: 'R4',
      category: 'sheet_metal',
      defectCategory: ok ? undefined : '漏标',
      title: '钣金件板厚标注',
      status,
      summary: ok ? `绿区：已标板厚 ${smt.thicknessValue}` : '漏标：钣金件缺少板厚标注（如 T=2mm）',
      details: ok ? [`板厚：${smt.thicknessValue}`] : ['未检出 T=xx / 板厚标注'],
      extractedValue: ok ? smt.thicknessValue ?? undefined : '漏标',
      suggestion: ok ? undefined : '请在图面空白处或标题栏补充板厚（如 T=2mm）',
      highlights: [
        {
          id: 'hl-r4',
          label: ok ? `板厚 ${smt.thicknessValue}` : '缺钣金板厚',
          defectTag: ok ? undefined : '漏标',
          box,
          status,
          isEstimatedRegion: !isValidBox(smt.box),
        },
      ],
    };
  },
};

function extractNominalDiameterKey(
  callout: string,
  nominalDiameter?: string | null,
): string | null {
  const candidates = [nominalDiameter, callout].filter(Boolean) as string[];
  for (const raw of candidates) {
    // Match Ø4.0, Φ4, D4.0, 直径4, or standalone diameter number near Ø/Φ
    const diaMatch = raw.match(/[ØΦφ∅Dd]\s*(\d+(?:\.\d+)?)/);
    if (diaMatch) {
      const n = Number(diaMatch[1]);
      if (Number.isFinite(n) && n > 0) return String(n);
    }
    if (raw === nominalDiameter) {
      const plainMatch = raw.match(/(\d+(?:\.\d+)?)/);
      if (plainMatch) {
        const n = Number(plainMatch[1]);
        if (Number.isFinite(n) && n > 0) return String(n);
      }
    }
  }
  return null;
}

function isSlottedPinHole(callout: string, holeShape?: string): boolean {
  if (holeShape === 'slotted') return true;
  return /(腰型|腰形|长圆|腰孔|槽销|slotted|oblong)/i.test(callout);
}

/**
 * 标准定位销孔公称直径白名单（mm）：仅 Ø2、Ø3、Ø4、Ø5、Ø6、Ø8、Ø10 计为销孔，其余一律不是销孔
 */
const ALLOWED_DOWEL_PIN_DIAMETERS = new Set<number>([2, 3, 4, 5, 6, 8, 10]);

function isAllowedDowelPinDiameter(diaKey: string | null): boolean {
  if (!diaKey) return false;
  const n = Number(diaKey);
  if (!Number.isFinite(n)) return false;
  return ALLOWED_DOWEL_PIN_DIAMETERS.has(n);
}

/**
 * R5 销孔销钉符号与公差
 * - 钣金类零件不存在有销孔，自动不适用
 * - 销孔种类限定：仅 Ø2、Ø3、Ø4、Ø5、Ø6、Ø8、Ø10 计为销孔，其余（如 Ø3.4、Ø4.5 等）均不是销孔
 * - 规则2：同类销孔只要有一处标注/符号算绿区
 * - 规则6：同类销孔X/Y方向可只标一个尺寸，不算漏标
 * - 补充规则：直径相同的腰型销孔和圆形销孔归为一类，图面不单独标注算绿区
 */
const dowelPinHolePlugin: AuditRulePlugin = {
  id: 'core-dowel-pin-holes',
  ruleCode: 'R5',
  name: '销孔符号与公差',
  category: 'dowel_pin',
  evaluate: ({ resolvedCategory, extraction }) => {
    if (resolvedCategory === 'sheet_metal') {
      return {
        id: 'core-dowel-pin-holes',
        ruleCode: 'R5',
        category: 'dowel_pin',
        title: '销孔符号与公差',
        status: 'na',
        summary: '钣金类零件不存在定位销孔，不适用',
        details: [],
        extractedValue: '不适用',
        highlights: [],
      };
    }

    const dp = extraction.dowelPinHoles;
    const rawHoles = Array.isArray(dp?.holes) ? dp.holes : [];

    // Filter strictly to standard dowel pin hole diameters (Ø2, Ø3, Ø4, Ø5, Ø6, Ø8, Ø10).
    // Any hole with a parsed diameter outside this set (e.g. Ø3.4, Ø4.5, Ø5.8, Ø12) is NOT a pin hole.
    const validDiaHoles = rawHoles.filter((h) =>
      isAllowedDowelPinDiameter(extractNominalDiameterKey(h.callout, h.nominalDiameter)),
    );
    // Keep unannotated slotted pin holes (no parsed diameter) only when a valid whitelisted round pin hole also exists
    const unannotatedSlottedPartners =
      validDiaHoles.length > 0
        ? rawHoles.filter(
            (h) =>
              extractNominalDiameterKey(h.callout, h.nominalDiameter) === null &&
              isSlottedPinHole(h.callout, h.holeShape),
          )
        : [];
    const filteredHoles = [...validDiaHoles, ...unannotatedSlottedPartners];

    if (!dp.hasPinHoles || filteredHoles.length === 0) {
      return {
        id: 'core-dowel-pin-holes',
        ruleCode: 'R5',
        category: 'dowel_pin',
        title: '销孔符号与公差',
        status: 'na',
        summary: '无定位销孔，不适用',
        details: [],
        extractedValue: '无销孔',
        highlights: [],
      };
    }

    // Group same-diameter circular & slotted pin holes into one unified class
    interface PinGroup {
      key: string;
      label: string;
      items: typeof dp.holes;
      hasSlotted: boolean;
      hasRound: boolean;
    }

    const groups: PinGroup[] = [];
    const keyMap = new Map<string, PinGroup>();

    for (let i = 0; i < filteredHoles.length; i++) {
      const hole = filteredHoles[i];
      const diaKey = extractNominalDiameterKey(hole.callout, hole.nominalDiameter);
      const slotted = isSlottedPinHole(hole.callout, hole.holeShape);
      const groupKey = diaKey ? `dia:${diaKey}` : `idx:${i}`;

      let grp = keyMap.get(groupKey);
      if (!grp) {
        grp = {
          key: groupKey,
          label: diaKey ? `Ø${diaKey}` : hole.callout,
          items: [],
          hasSlotted: false,
          hasRound: false,
        };
        keyMap.set(groupKey, grp);
        groups.push(grp);
      }
      grp.items.push(hole);
      if (slotted || hole.holeShape === 'mixed') grp.hasSlotted = true;
      if (!slotted || hole.holeShape === 'mixed') grp.hasRound = true;
    }

    // If an unannotated slotted pin hole had no parsed diameter, merge it into an existing passing group
    const passingGroups = groups.filter((g) =>
      g.items.some(
        (h) =>
          (h.hasPinSymbol || (typeof h.symbolMarkedCount === 'number' && h.symbolMarkedCount >= 1)) &&
          h.hasDiameterTolerance &&
          !isEmptyValue(h.diameterToleranceText),
      ),
    );

    const errors: string[] = [];
    const details: string[] = [];
    const highlights: AuditHighlight[] = [];

    groups.forEach((grp, idx) => {
      // Unannotated slotted pin hole without parsed diameter inherits same-diameter round pin hole pass
      const isUnannotatedSlottedOnly =
        grp.hasSlotted &&
        !grp.hasRound &&
        !grp.key.startsWith('dia:') &&
        passingGroups.length > 0;

      const symOk =
        isUnannotatedSlottedOnly ||
        grp.items.some(
          (h) =>
            h.hasPinSymbol ||
            (typeof h.symbolMarkedCount === 'number' && h.symbolMarkedCount >= 1),
        );

      const tolItem = grp.items.find(
        (h) => h.hasDiameterTolerance && !isEmptyValue(h.diameterToleranceText),
      );
      const tolOk = isUnannotatedSlottedOnly || Boolean(tolItem);

      const displayCallout =
        grp.items.find((h) => !isSlottedPinHole(h.callout, h.holeShape))?.callout ||
        grp.items[0].callout;
      const mergedNote = grp.hasRound && grp.hasSlotted ? '（含同径腰型销孔）' : '';

      const grpStatus: AuditStatus = symOk && tolOk ? 'pass' : 'fail';
      const missingParts: string[] = [];
      if (!symOk) missingParts.push('缺销钉符号');
      if (!tolOk) missingParts.push('缺孔径公差');

      details.push(
        `${displayCallout}${mergedNote}：销钉符号[${symOk ? '有' : '缺'}] · 孔径公差[${tolOk ? tolItem?.diameterToleranceText || '同组已标' : '缺'}]`,
      );

      if (missingParts.length > 0) {
        errors.push(`${displayCallout}(${missingParts.join('/')})`);
      }

      const primaryHole = grp.items[0];
      const targetBox =
        grpStatus === 'fail' && isValidBox(primaryHole.missingSymbolBox)
          ? primaryHole.missingSymbolBox
          : isValidBox(primaryHole.box)
            ? primaryHole.box
            : FALLBACK_BOXES.mainViewZone;

      highlights.push({
        id: `hl-r5-${idx}`,
        label:
          grpStatus === 'pass'
            ? `${displayCallout}${mergedNote} 合格`
            : `${displayCallout} ${missingParts.join('/')}`,
        defectTag: grpStatus === 'fail' ? '漏标' : undefined,
        box: targetBox,
        status: grpStatus,
        isEstimatedRegion: !isValidBox(primaryHole.missingSymbolBox) && !isValidBox(primaryHole.box),
      });
    });

    const status: AuditStatus = errors.length === 0 ? 'pass' : 'fail';

    return {
      id: 'core-dowel-pin-holes',
      ruleCode: 'R5',
      category: 'dowel_pin',
      defectCategory: status === 'fail' ? '漏标' : undefined,
      title: '销孔符号与公差',
      status,
      summary:
        status === 'pass'
          ? `绿区：${groups.length} 组销孔符号与孔径公差齐全（同径腰型/圆形销孔归为一类）`
          : `漏标：${errors.join('；')}`,
      details,
      extractedValue: `${groups.length} 组销孔`,
      suggestion:
        status === 'fail'
          ? '同径圆形与腰型销孔归为一类，至少需一处标明销钉符号及孔径公差'
          : undefined,
      highlights,
    };
  },
};

/**
 * R6 中心线规范核验（规则5：对称标注视图必须有中心线；规则7：所有视图的孔中心线未添加均算红区）
 */
const centerlinePlugin: AuditRulePlugin = {
  id: 'core-centerlines',
  ruleCode: 'R6',
  name: '对称与所有视图孔中心线',
  category: 'centerline',
  evaluate: ({ auditMode, extraction }) => {
    const cl = extraction.centerlineAnalysis;
    const errors: string[] = [];
    const details: string[] = [];
    const highlights: AuditHighlight[] = [];

    // 规则5：对称标注视图中心线（尺寸链/坐标标注方式下的视图不需要对称中心线，直接算绿区）
    const isChainOrCoord = cl?.dimensioningStyle === 'chain_or_coordinate';
    const symMissing =
      !isChainOrCoord &&
      cl?.hasSymmetricalDimensionedView &&
      cl?.symmetricalViewsHaveCenterline === false;
    if (symMissing) {
      const symItems = cl.missingSymmetryDetails ?? [];
      if (symItems.length > 0) {
        symItems.forEach((item, idx) => {
          errors.push(item.description || '对称标注视图缺中心线');
          highlights.push({
            id: `hl-r6-sym-${idx}`,
            label: item.description || '对称视图缺中心线',
            defectTag: '漏标',
            box: isValidBox(item.box) ? item.box : FALLBACK_BOXES.mainViewZone,
            status: 'fail',
            isEstimatedRegion: !isValidBox(item.box),
          });
        });
      } else {
        errors.push('对称标注视图缺少对称中心线');
        highlights.push({
          id: 'hl-r6-sym-0',
          label: '对称视图缺中心线',
          defectTag: '漏标',
          box: FALLBACK_BOXES.mainViewZone,
          status: 'fail',
          isEstimatedRegion: true,
        });
      }
    } else if (isChainOrCoord) {
      details.push('尺寸链/坐标标注视图：无需对称中心线（绿区）');
    } else if (cl?.hasSymmetricalDimensionedView) {
      details.push('对称视图中心线：已绘制');
    }

    // 规则7：所有视图孔中心线 —— 优先使用 PDF 矢量几何精确解析，彻底杜绝大尺寸图纸小孔像素模糊误判！
    const vec = cl?.vectorHoleCheck;
    if (vec?.isVectorPdf && vec.totalHolesDetected > 0) {
      if (vec.missingHoles.length > 0) {
        errors.push(
          `矢量解析共检出 ${vec.totalHolesDetected} 个圆孔，其中 ${vec.missingHoles.length} 处未添加十字中心线`,
        );
        const maxBoxes = Math.min(vec.missingHoles.length, 10);
        for (let i = 0; i < maxBoxes; i++) {
          const mh = vec.missingHoles[i];
          highlights.push({
            id: `hl-r6-vec-${i}`,
            label: `孔缺十字中心线 #${i + 1}`,
            defectTag: '漏标',
            box: mh.box,
            status: 'fail',
            isEstimatedRegion: false,
          });
        }
      } else {
        details.push(
          `PDF矢量几何精确核验：全部 ${vec.totalHolesDetected} 个圆孔均已添加十字中心线`,
        );
      }

      // 仅在「高级审核」模式下，额外保留视觉检出的明确虚线/剖面孔轴向中心线缺失项（排除圆孔十字误判）
      if (auditMode === 'strict') {
        const dashedHoleIssues = (cl?.missingHoleCenterlineDetails ?? []).filter((item) =>
          /(虚线|剖面|轴向)/i.test(item.description || ''),
        );
        dashedHoleIssues.forEach((item, idx) => {
          const desc = (item.description || '虚线孔缺轴向中心线').trim();
          errors.push(desc);
          highlights.push({
            id: `hl-r6-dash-${idx}`,
            label: desc,
            defectTag: '漏标',
            box: isValidBox(item.box) ? item.box : FALLBACK_BOXES.mainViewZone,
            status: 'fail',
            isEstimatedRegion: !isValidBox(item.box),
          });
        });
      }
    } else {
      // 非矢量 PDF（扫描件）回退到视觉解析
      const viewChecks = cl?.viewCenterlineChecks ?? [];
      const failedViewChecks =
        auditMode === 'strict'
          ? viewChecks.filter(
              (vc) => vc.hasHolesInView && vc.allHolesHaveCenterlineInView === false,
            )
          : [];
      const holeItems = cl?.missingHoleCenterlineDetails ?? [];
      const holeMissing =
        cl?.allHolesHaveCenterline === false || holeItems.length > 0 || failedViewChecks.length > 0;

      if (holeMissing) {
        const seenDesc = new Set<string>();

        holeItems.forEach((item, idx) => {
          const desc = (item.description || '孔缺少中心线').trim();
          seenDesc.add(desc);
          errors.push(desc);
          highlights.push({
            id: `hl-r6-hole-${idx}`,
            label: desc,
            defectTag: '漏标',
            box: isValidBox(item.box) ? item.box : FALLBACK_BOXES.mainViewZone,
            status: 'fail',
            isEstimatedRegion: !isValidBox(item.box),
          });
        });

        failedViewChecks.forEach((vc, idx) => {
          const alreadyMentioned = Array.from(seenDesc).some((d) => d.includes(vc.viewName));
          if (!alreadyMentioned) {
            const desc = vc.missingNote
              ? `${vc.viewName}：${vc.missingNote}`
              : `${vc.viewName}存在孔未添加中心线`;
            seenDesc.add(desc);
            errors.push(desc);
            highlights.push({
              id: `hl-r6-viewhole-${idx}`,
              label: desc,
              defectTag: '漏标',
              box: isValidBox(vc.box) ? vc.box : FALLBACK_BOXES.mainViewZone,
              status: 'fail',
              isEstimatedRegion: !isValidBox(vc.box),
            });
          }
        });

        if (seenDesc.size === 0) {
          errors.push('存在视图中的孔未添加中心线');
          highlights.push({
            id: 'hl-r6-hole-0',
            label: '孔缺中心线',
            defectTag: '漏标',
            box: FALLBACK_BOXES.mainViewZone,
            status: 'fail',
            isEstimatedRegion: true,
          });
        }
      } else {
        details.push('全视图孔中心线：所有视图的孔均已添加中心线');
      }
    }

    const status: AuditStatus = errors.length === 0 ? 'pass' : 'fail';
    const vecSummarySuffix =
      vec?.isVectorPdf && vec.totalHolesDetected > 0
        ? `（矢量核验 ${vec.totalHolesDetected} 孔全部合格）`
        : '';

    return {
      id: 'core-centerlines',
      ruleCode: 'R6',
      category: 'centerline',
      defectCategory: status === 'fail' ? '漏标' : undefined,
      title: '对称与所有视图孔中心线',
      status,
      summary:
        status === 'pass'
          ? `绿区：所有视图孔中心线与对称中心线均齐全${vecSummarySuffix}`
          : `漏标：${errors.join('；')}`,
      details: details.length > 0 ? details : errors,
      extractedValue: status === 'pass' ? '全视图齐全' : `${errors.length} 处缺中心线`,
      suggestion: status === 'fail' ? '请为标红处未添加中心线的孔补充标准中心线' : undefined,
      highlights,
    };
  },
};

/**
 * R7 技术注释与关键标注冲突核验（规则2 & 规则4：同类孔一处标注算绿区，允许非重点尺寸如沉孔/螺丝孔/通孔X/Y定位漏标）
 */
const notesAndCriticalDefectsPlugin: AuditRulePlugin = {
  id: 'core-notes-and-defects',
  ruleCode: 'R7',
  name: '图面注释与关键标注',
  category: 'notes',
  evaluate: ({ extraction }) => {
    const na = extraction.notesAnalysis;
    const notesList = extraction.drawingNotes ?? [];
    // Exclude surface roughness defects & unannotated slotted pin holes (same-diameter round/slotted pin holes are green)
    const defects = (extraction.dimensionDefects ?? []).filter((d) => {
      const desc = d.description || '';
      if (/(粗糙度|光洁度|\bRa\s*\d)/i.test(desc)) return false;
      if (
        extraction.dowelPinHoles?.hasPinHoles &&
        /(腰型|腰形|长圆).*(销孔|孔).*(未标|漏标|缺少标注|无标注)/i.test(desc)
      ) {
        return false;
      }
      return true;
    });

    const errors: string[] = [];
    const warnings: string[] = [];
    const highlights: AuditHighlight[] = [];
    let defectCategory: DefectCategory | undefined;

    const notesBox = isValidBox(na?.notesBox) ? na.notesBox : FALLBACK_BOXES.notesBlock;

    if (!na?.hasNotesBlock && notesList.length === 0) {
      defectCategory = '漏标';
      errors.push('缺技术要求/注意事项注释');
      highlights.push({
        id: 'hl-r7-notes',
        label: '缺技术要求注释',
        defectTag: '漏标',
        box: notesBox,
        status: 'fail',
        isEstimatedRegion: !isValidBox(na?.notesBox),
      });
    }

    // Only keep critical dimension conflicts/errors (non-critical X/Y omissions are permitted by Rule 4)
    defects.forEach((d, idx) => {
      const isConflictOrWrong =
        d.defectType === 'wrong_dimension' || d.defectType === 'conflict_dimension';
      const itemStatus: AuditStatus =
        d.severity === 'fail' || isConflictOrWrong ? 'fail' : 'warning';
      const cat: DefectCategory = isConflictOrWrong ? '标注错误' : '漏标';

      if (itemStatus === 'fail') {
        defectCategory = defectCategory || cat;
        errors.push(d.description);
      } else {
        warnings.push(d.description);
      }

      highlights.push({
        id: `hl-r7-dim-${idx}`,
        label: d.description,
        defectTag: cat,
        box: isValidBox(d.box) ? d.box : FALLBACK_BOXES.mainViewZone,
        status: itemStatus,
        isEstimatedRegion: !isValidBox(d.box),
      });
    });

    const status: AuditStatus = errors.length > 0 ? 'fail' : warnings.length > 0 ? 'warning' : 'pass';
    if (status === 'pass') {
      highlights.push({
        id: 'hl-r7-ok',
        label: `注释齐全 (${notesList.length}条)`,
        box: notesBox,
        status: 'pass',
      });
    }

    return {
      id: 'core-notes-and-defects',
      ruleCode: 'R7',
      category: 'notes',
      defectCategory: status === 'pass' ? undefined : defectCategory || '漏标',
      title: '图面注释与关键标注',
      status,
      summary:
        status === 'pass'
          ? `绿区：技术注释(${notesList.length}条)齐全，无标注冲突`
          : `${defectCategory || '漏标'}：${[...errors, ...warnings].join('；')}`,
      details:
        status === 'pass'
          ? [`技术注释：${notesList.length} 条`]
          : [...errors, ...warnings],
      extractedValue: `${notesList.length}条注释`,
      suggestion: status !== 'pass' ? '补充缺失注释或修正冲突标注' : undefined,
      highlights,
    };
  },
};

export const CORE_AUDIT_PLUGINS: AuditRulePlugin[] = [
  titleBlockPlugin,
  materialFinishPlugin,
  viewsAndEnvelopePlugin,
  sheetMetalThicknessPlugin,
  dowelPinHolePlugin,
  centerlinePlugin,
  notesAndCriticalDefectsPlugin,
];

function buildExtensionPlugins(customRules: CustomAuditRule[]): AuditRulePlugin[] {
  return customRules
    .filter((r) => r.enabled)
    .map((rule) => ({
      id: rule.id,
      ruleCode: rule.code,
      name: rule.name,
      category: 'extension' as const,
      evaluate: ({ resolvedCategory, extraction }) => {
        if (!rule.applicableCategories.includes(resolvedCategory)) {
          return {
            id: rule.id,
            ruleCode: rule.code,
            category: 'extension',
            title: rule.name,
            status: 'na',
            summary: `仅适用 ${rule.applicableCategories.map((c) => PART_CATEGORY_LABELS[c]).join('/')}`,
            details: [],
            extractedValue: '不适用',
            highlights: [],
          };
        }

        const res = extraction.extensionRuleResults?.find((r) => r.ruleId === rule.id);
        if (!res) {
          return {
            id: rule.id,
            ruleCode: rule.code,
            category: 'extension',
            defectCategory: '扩展项异常',
            title: rule.name,
            status: 'warning',
            summary: '扩展规则未返回明确判定，请复核',
            details: [],
            highlights: [],
          };
        }

        const effectiveStatus: AuditStatus =
          res.status === 'fail' && rule.severity === 'warning' ? 'warning' : res.status;

        const highlights: AuditHighlight[] = [];
        if (isValidBox(res.box)) {
          highlights.push({
            id: `hl-${rule.id}`,
            label: `${rule.code} ${res.summary}`,
            defectTag: effectiveStatus === 'fail' ? '扩展项异常' : undefined,
            box: res.box,
            status: effectiveStatus,
          });
        }

        return {
          id: rule.id,
          ruleCode: rule.code,
          category: 'extension',
          defectCategory: effectiveStatus === 'fail' ? '扩展项异常' : undefined,
          title: rule.name,
          status: effectiveStatus,
          summary: res.summary,
          details: [res.detail, ...(res.evidence ? [`依据：${res.evidence}`] : [])].filter(Boolean),
          extractedValue: res.evidence || undefined,
          suggestion: res.suggestion || undefined,
          highlights,
        };
      },
    }));
}

/** Recalculate summary counters & overall verdict after any manual edit, false-positive dismissal, or manual annotation */
export function recalculateReportCounters(report: AuditReport): AuditReport {
  const activeChecks = report.checks.filter((c) => c.reviewDisposition !== 'false_positive');
  const passCount = activeChecks.filter((c) => c.status === 'pass').length;
  const failCount = activeChecks.filter((c) => c.status === 'fail').length;
  const warningCount = activeChecks.filter((c) => c.status === 'warning').length;
  const naCount =
    activeChecks.filter((c) => c.status === 'na').length +
    report.checks.filter((c) => c.reviewDisposition === 'false_positive').length;
  const overallStatus: 'pass' | 'fail' | 'warning' =
    failCount > 0 ? 'fail' : warningCount > 0 ? 'warning' : 'pass';

  return {
    ...report,
    overallStatus,
    passCount,
    failCount,
    warningCount,
    naCount,
  };
}

export function evaluateAuditReport(params: {
  fileName: string;
  requestedCategory: PartCategory;
  auditMode?: AuditMode;
  extraction: DrawingExtractionResult;
  materialRules: MaterialRule[];
  customRules: CustomAuditRule[];
  coreModuleConfigs?: CoreModuleConfig[];
  extraPlugins?: AuditRulePlugin[];
  preserveManualChecks?: AuditCheckItem[];
}): AuditReport {
  const auditMode: AuditMode = params.auditMode ?? 'standard';
  const resolvedCategory: ResolvedPartCategory =
    params.requestedCategory === 'auto'
      ? params.extraction.detectedCategory
      : params.requestedCategory;

  const normalizedMaterials = normalizeMaterialRules(params.materialRules);
  const resolvedCoreConfigs = mergeCoreModuleConfigs(params.coreModuleConfigs);
  const coreConfigMap = new Map(resolvedCoreConfigs.map((cfg) => [cfg.id, cfg]));

  const context: AuditPluginContext = {
    fileName: params.fileName,
    auditMode,
    resolvedCategory,
    extraction: params.extraction,
    materialRules: normalizedMaterials,
    customRules: params.customRules,
  };

  const configuredCorePlugins: AuditRulePlugin[] = CORE_AUDIT_PLUGINS.filter((plugin) => {
    const cfg = coreConfigMap.get(plugin.id);
    return !cfg || cfg.enabled;
  }).map((plugin) => {
    const cfg = coreConfigMap.get(plugin.id);
    if (!cfg) return plugin;
    return {
      ...plugin,
      ruleCode: cfg.ruleCode,
      name: cfg.name,
      evaluate: (ctx) => {
        if (
          cfg.applicableCategories.length > 0 &&
          !cfg.applicableCategories.includes(ctx.resolvedCategory)
        ) {
          return {
            id: plugin.id,
            ruleCode: cfg.ruleCode,
            category: plugin.category,
            title: cfg.name,
            status: 'na',
            summary:
              plugin.id === 'core-dowel-pin-holes' && ctx.resolvedCategory === 'sheet_metal'
                ? '钣金类零件不存在定位销孔，不适用'
                : `仅适用 ${cfg.applicableCategories.map((c) => PART_CATEGORY_LABELS[c]).join('/')}，当前不适用`,
            details: [],
            extractedValue: '不适用',
            highlights: [],
          };
        }

        const result = plugin.evaluate(ctx);
        const downgraded = cfg.severity === 'warning' && result.status === 'fail';
        const effectiveStatus: AuditStatus = downgraded ? 'warning' : result.status;

        return {
          ...result,
          ruleCode: cfg.ruleCode,
          title: cfg.name,
          status: effectiveStatus,
          highlights: downgraded
            ? result.highlights.map((h) => ({
                ...h,
                status: h.status === 'fail' ? 'warning' : h.status,
              }))
            : result.highlights,
        };
      },
    };
  });

  const pipeline: AuditRulePlugin[] = [
    ...configuredCorePlugins,
    ...buildExtensionPlugins(params.customRules),
    ...(params.extraPlugins ?? []),
  ];

  const coreChecks = pipeline.map((plugin) => plugin.evaluate(context));
  const manualChecks = (params.preserveManualChecks ?? []).filter((c) => c.isManual);
  const checks = [...coreChecks, ...manualChecks];

  const titleBlockIssues = computeTitleBlockFieldIssues(
    params.fileName,
    params.extraction,
    normalizedMaterials,
  );

  return recalculateReportCounters({
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileName: params.fileName,
    auditedAt: new Date().toISOString(),
    auditMode,
    requestedCategory: params.requestedCategory,
    resolvedCategory,
    categoryReason: params.extraction.categoryReason,
    overallStatus: 'pass',
    passCount: 0,
    failCount: 0,
    warningCount: 0,
    naCount: 0,
    titleBlockIssues,
    extraction: params.extraction,
    checks,
  });
}
