export type PartCategory = 'auto' | 'lathe' | 'cnc' | 'sheet_metal';
export type ResolvedPartCategory = 'lathe' | 'cnc' | 'sheet_metal';
export type AuditStatus = 'pass' | 'fail' | 'warning' | 'na';
export type AuditMode = 'strict' | 'standard';
export type HardnessRequirementLocation = 'none' | 'title_block' | 'drawing_notes' | 'forbidden';
export type SurfaceTreatmentMode = 'restricted' | 'forbidden' | 'any';

/** Concise standardized engineering defect categories */
export type DefectCategory =
  | '缺信息'
  | '材质表处配错'
  | '材质硬度配错'
  | '缺视图'
  | '漏标'
  | '标注错误'
  | '扩展项异常'
  | '人工批注';

export const DEFECT_CATEGORY_OPTIONS: DefectCategory[] = [
  '漏标',
  '缺信息',
  '材质表处配错',
  '材质硬度配错',
  '缺视图',
  '标注错误',
  '人工批注',
];

/** Normalized [ymin, xmin, ymax, xmax] coordinates on a 0..1000 scale */
export type BoundingBox2D = [number, number, number, number];

export const PART_CATEGORY_LABELS: Record<PartCategory, string> = {
  auto: '自动识别',
  lathe: '车床件',
  cnc: 'CNC件',
  sheet_metal: '钣金件',
};

export const STATUS_LABELS: Record<AuditStatus, string> = {
  pass: '绿区·通过',
  fail: '红区·异常',
  warning: '需复核',
  na: '不适用',
};

export const AUDIT_MODE_LABELS: Record<AuditMode, string> = {
  standard: '标准审核',
  strict: '高级审核',
};

export interface MaterialRule {
  id: string;
  materialCode: string;
  aliases: string[];
  surfaceTreatmentMode?: SurfaceTreatmentMode;
  allowedSurfaceTreatments: string[];
  allowBlankSurfaceTreatment: boolean;
  hardnessLocation: HardnessRequirementLocation;
  hardnessHint: string;
  notes: string;
  /** V2.0.0: 新增材质尚未由管理员配置表处/硬度要求，当前按不限制处理 */
  pendingSetup?: boolean;
}

export interface CustomAuditRule {
  id: string;
  code: string;
  name: string;
  description: string;
  promptInstruction: string;
  applicableCategories: ResolvedPartCategory[];
  severity: 'fail' | 'warning';
  enabled: boolean;
  isBuiltInExtension?: boolean;
}

export interface CoreModuleConfig {
  id: string;
  ruleCode: string;
  name: string;
  description: string;
  applicableCategories: ResolvedPartCategory[];
  severity: 'fail' | 'warning';
  enabled: boolean;
  customGuidance: string;
}

export interface TitleBlockExtracted {
  drawingNumber: string | null;
  topCornerDrawingNumber?: string | null;
  material: string | null;
  surfaceTreatment: string | null;
  hardnessInTitleBlock: string | null;
  scale: string | null;
  revision: string | null;
  drawnBy: string | null;
  checkedBy: string | null;
  approvedBy: string | null;
  quantity: string | null;
  projectName: string | null;
  companyName: string | null;
  sheetSize: string | null;
  hasGeneralToleranceTable?: boolean;
  hasProjectionSymbol?: boolean;
  titleBlockErrors?: string[];
  titleBlockBox?: BoundingBox2D | null;
}

export interface DetectedView {
  name: string;
  description: string;
  box?: BoundingBox2D | null;
}

export interface EnvelopeDimensionBox {
  label: string;
  box: BoundingBox2D;
}

export interface DimensionDefectItem {
  defectType: 'missing_dimension' | 'wrong_dimension' | 'missing_tolerance' | 'conflict_dimension';
  description: string;
  suggestion: string;
  severity: 'fail' | 'warning';
  box?: BoundingBox2D | null;
}

export interface CenterlineIssueItem {
  issueType: 'missing_symmetry_centerline' | 'missing_hole_centerline';
  description: string;
  box?: BoundingBox2D | null;
}

export interface ViewCenterlineCheckItem {
  viewName: string;
  hasHolesInView: boolean;
  allHolesHaveCenterlineInView: boolean;
  missingNote?: string | null;
  box?: BoundingBox2D | null;
}

export interface VectorMissingHoleItem {
  cxNorm: number;
  cyNorm: number;
  radiusPt: number;
  arms: string;
  box: BoundingBox2D;
}

export interface VectorCenterlineAnalysis {
  isVectorPdf: boolean;
  totalHolesDetected: number;
  holesWithCenterline: number;
  missingHoles: VectorMissingHoleItem[];
}

export interface CenterlineAnalysisExtracted {
  dimensioningStyle?: 'chain_or_coordinate' | 'symmetric' | 'mixed';
  hasSymmetricalDimensionedView: boolean;
  symmetricalViewsHaveCenterline: boolean;
  allHolesHaveCenterline: boolean;
  viewCenterlineChecks?: ViewCenterlineCheckItem[];
  missingSymmetryDetails: CenterlineIssueItem[];
  missingHoleCenterlineDetails: CenterlineIssueItem[];
  vectorHoleCheck?: VectorCenterlineAnalysis;
  summary: string;
}

export interface NotesAnalysisExtracted {
  hasNotesBlock: boolean;
  hasSurfaceRoughnessNote: boolean;
  surfaceRoughnessValue: string | null;
  hasChamferOrDeburrNote: boolean;
  missingNotes: string[];
  notesBox?: BoundingBox2D | null;
  roughnessBox?: BoundingBox2D | null;
}

export interface PinHoleExtracted {
  callout: string;
  holeShape?: 'round' | 'slotted' | 'mixed';
  nominalDiameter?: string | null;
  expectedCount?: number;
  symbolMarkedCount?: number;
  hasPinSymbol: boolean;
  pinSymbolDescription: string;
  hasDiameterTolerance: boolean;
  diameterToleranceText: string | null;
  hasPositionTolerance: boolean;
  positionToleranceText: string | null;
  notes: string;
  box?: BoundingBox2D | null;
  missingSymbolBox?: BoundingBox2D | null;
}

export interface ExtensionRuleExtractionResult {
  ruleId: string;
  status: AuditStatus;
  summary: string;
  detail: string;
  evidence: string;
  suggestion?: string;
  box?: BoundingBox2D | null;
}

export interface DrawingExtractionResult {
  detectedCategory: ResolvedPartCategory;
  categoryReason: string;
  titleBlock: TitleBlockExtracted;
  drawingNotes: string[];
  hardnessInNotes: string | null;
  notesAnalysis: NotesAnalysisExtracted;
  viewsAnalysis: {
    viewCount: number;
    hasThreeViews: boolean;
    projectionMethod: string;
    missingViews: string[];
    viewIssues: string[];
    missingViewRegionBox?: BoundingBox2D | null;
    detectedViews: DetectedView[];
  };
  envelopeDimensions: {
    isComplete: boolean;
    length: string | null;
    width: string | null;
    height: string | null;
    outerDiameter: string | null;
    summary: string;
    missingDimensions: string[];
    dimensionBoxes: EnvelopeDimensionBox[];
  };
  centerlineAnalysis: CenterlineAnalysisExtracted;
  dimensionDefects: DimensionDefectItem[];
  sheetMetalThickness: {
    hasThicknessAnnotation: boolean;
    thicknessValue: string | null;
    locationDescription: string | null;
    box?: BoundingBox2D | null;
  };
  dowelPinHoles: {
    hasPinHoles: boolean;
    holes: PinHoleExtracted[];
    summary: string;
  };
  extensionRuleResults: ExtensionRuleExtractionResult[];
}

export interface AuditHighlight {
  id?: string;
  label: string;
  box: BoundingBox2D;
  status: AuditStatus;
  defectTag?: string;
  isEstimatedRegion?: boolean;
  isManual?: boolean;
}

export interface AuditCheckItem {
  id: string;
  ruleCode: string;
  category:
    | 'title_block'
    | 'material_finish'
    | 'views_envelope'
    | 'sheet_metal'
    | 'dowel_pin'
    | 'centerline'
    | 'notes'
    | 'dimensions'
    | 'extension'
    | 'manual';
  defectCategory?: DefectCategory;
  title: string;
  status: AuditStatus;
  summary: string;
  details: string[];
  extractedValue?: string;
  suggestion?: string;
  highlights: AuditHighlight[];
  isManual?: boolean;
  isManuallyEdited?: boolean;
}

export interface TitleBlockFieldIssue {
  fieldKey: string;
  label: string;
  status: 'ok' | 'missing' | 'error' | 'warning';
  reason?: string;
}

export interface AuditPluginContext {
  fileName: string;
  auditMode: AuditMode;
  resolvedCategory: ResolvedPartCategory;
  extraction: DrawingExtractionResult;
  materialRules: MaterialRule[];
  customRules: CustomAuditRule[];
}

/**
 * 可扩展审图插件标准接口（用于后续接入自定义工艺检查或第三方 PDM/PLM 审图规则）
 */
export interface AuditRulePlugin {
  id: string;
  ruleCode: string;
  name: string;
  category: AuditCheckItem['category'];
  evaluate: (context: AuditPluginContext) => AuditCheckItem;
}

export interface AuditReport {
  id: string;
  fileName: string;
  auditedAt: string;
  auditMode: AuditMode;
  requestedCategory: PartCategory;
  resolvedCategory: ResolvedPartCategory;
  categoryReason: string;
  overallStatus: 'pass' | 'fail' | 'warning';
  passCount: number;
  failCount: number;
  warningCount: number;
  naCount: number;
  titleBlockIssues: TitleBlockFieldIssue[];
  extraction: DrawingExtractionResult;
  checks: AuditCheckItem[];
}

export interface SampleDrawingInfo {
  id: string;
  fileName: string;
  drawingNumber: string;
  category: ResolvedPartCategory;
  url: string;
  summary: string;
}

export interface AuditRequestPayload {
  fileName: string;
  pdfBase64: string;
  renderedImageBase64?: string;
  partCategory: PartCategory;
  auditMode?: AuditMode;
  materialRules: MaterialRule[];
  customRules: CustomAuditRule[];
  coreModuleConfigs?: CoreModuleConfig[];
}

/** 服务端保存的审图规则快照（V2.0.0，仅管理员可读写） */
export interface RulesSnapshot {
  materialRules: MaterialRule[];
  coreModuleConfigs: CoreModuleConfig[];
  customRules: CustomAuditRule[];
  /** 种子版本：用于一次性补入新版本默认材质 */
  seedVersion: number;
  /** 每次保存 +1 */
  revision: number;
  updatedAt: string;
}
