import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Monitor,
  Moon,
  PanelLeftClose,
  Sun,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  BrandLogoST,
  IconAdminShield,
  IconAiChip,
  IconMaterialPalette,
  IconReviewBlueprint,
  IconRuleGears,
  IconUploadPdf,
} from './components/EngineeringIcons';
import {
  AdminAuthStatus,
  AuditCheckItem,
  AuditMode,
  AuditReport,
  CheckReviewDisposition,
  CoreModuleConfig,
  CustomAuditRule,
  EnginePublicConfig,
  ManualSignOff,
  MaterialRule,
  PART_CATEGORY_LABELS,
  PartCategory,
} from './shared/auditTypes';
import {
  DEFAULT_CORE_MODULE_CONFIGS,
  DEFAULT_CUSTOM_RULES,
  DEFAULT_MATERIAL_RULES,
  evaluateAuditReport,
  mergeCoreModuleConfigs,
  normalizeMaterialRules,
  recalculateReportCounters,
} from './shared/ruleEngine';
import {
  renderPdfToPng,
  RenderedPdfPage,
  SIGN_OFF_LABELS,
  uint8ArrayToBase64,
} from './utils/pdfUtils';
import {
  CadPdfViewer,
  CanvasViewMode,
  GridDrawingSummary,
  NewManualAnnotationPayload,
} from './components/CadPdfViewer';
import { AuditReportPanel, CheckEditPatch } from './components/AuditReportPanel';
import { MaterialMatrixView } from './components/MaterialMatrixView';
import { ExtensionRulesView } from './components/ExtensionRulesView';
import { AdminAuthModal } from './components/AdminAuthModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

type ActiveTab = 'workbench' | 'materials' | 'extensions';
type ThemeMode = 'system' | 'dark' | 'light';

interface DrawingItem {
  id: string;
  fileName: string;
  pdfBytes: Uint8Array;
  requestedCategory: PartCategory;
  report: AuditReport | null;
  error: string | null;
  thumbnailUrl?: string;
}

const MAX_BATCH_AUDIT = 9;

const STORAGE_THEME_MODE_KEY = 'mech_audit_theme_mode_v1';
const STORAGE_ADMIN_TOKEN_KEY = 'mech_audit_admin_token_v1';

const ENGINE_SHORT_LABELS: Record<string, string> = {
  'agy-cli': 'agy CLI',
  'gemini-api': 'Gemini API',
  'openai-compat': '兼容视觉 API',
};

function loadStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_THEME_MODE_KEY);
    if (raw === 'system' || raw === 'dark' || raw === 'light') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

function loadStoredAdminToken(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

function createBlankExtraction() {
  return {
    detectedCategory: 'cnc' as const,
    categoryReason: '人工手动审核',
    titleBlock: {
      drawingNumber: null,
      material: null,
      surfaceTreatment: null,
      hardnessInTitleBlock: null,
      scale: null,
      revision: null,
      drawnBy: null,
      checkedBy: null,
      approvedBy: null,
      quantity: null,
      projectName: null,
      companyName: null,
      sheetSize: null,
    },
    drawingNotes: [],
    hardnessInNotes: null,
    notesAnalysis: {
      hasNotesBlock: false,
      hasSurfaceRoughnessNote: false,
      surfaceRoughnessValue: null,
      hasChamferOrDeburrNote: false,
      missingNotes: [],
    },
    viewsAnalysis: {
      viewCount: 0,
      hasThreeViews: false,
      projectionMethod: '未核验',
      missingViews: [],
      viewIssues: [],
      detectedViews: [],
    },
    envelopeDimensions: {
      isComplete: false,
      length: null,
      width: null,
      height: null,
      outerDiameter: null,
      summary: '',
      missingDimensions: [],
      dimensionBoxes: [],
    },
    centerlineAnalysis: {
      hasSymmetricalDimensionedView: false,
      symmetricalViewsHaveCenterline: true,
      allHolesHaveCenterline: true,
      missingSymmetryDetails: [],
      missingHoleCenterlineDetails: [],
      summary: '',
    },
    dimensionDefects: [],
    sheetMetalThickness: {
      hasThicknessAnnotation: false,
      thicknessValue: null,
      locationDescription: null,
    },
    dowelPinHoles: {
      hasPinHoles: false,
      holes: [],
      summary: '',
    },
    extensionRuleResults: [],
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('workbench');
  const [auditMode, setAuditMode] = useState<AuditMode>('standard');
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadStoredThemeMode);

  const [materialRules, setMaterialRules] = useState<MaterialRule[]>(() =>
    normalizeMaterialRules(DEFAULT_MATERIAL_RULES),
  );
  const [customRules, setCustomRules] = useState<CustomAuditRule[]>(() => DEFAULT_CUSTOM_RULES);
  const [coreModuleConfigs, setCoreModuleConfigs] = useState<CoreModuleConfig[]>(() =>
    mergeCoreModuleConfigs(DEFAULT_CORE_MODULE_CONFIGS),
  );
  const [engineConfig, setEngineConfig] = useState<EnginePublicConfig | null>(null);

  const [adminToken, setAdminToken] = useState<string | null>(loadStoredAdminToken);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus>({
    initialized: false,
    authenticated: false,
    username: 'admin',
    requireAdminForRules: true,
  });
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [adminModalInitialTab, setAdminModalInitialTab] = useState<'auth' | 'engine' | 'snapshots'>('auth');
  const [isQueueOpen, setIsQueueOpen] = useState(true);
  // Start with inspector collapsed so the drawing viewport gets maximum screen space
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [canvasViewMode, setCanvasViewMode] = useState<CanvasViewMode>('single');
  const [batchSelectedIds, setBatchSelectedIds] = useState<string[]>([]);
  const [toastMsg, setToastMsg] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [renderedPage, setRenderedPage] = useState<RenderedPdfPage | null>(null);
  const [isRenderingPdf, setIsRenderingPdf] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [auditingIds, setAuditingIds] = useState<Record<string, boolean>>({});
  const [auditProgressMap, setAuditProgressMap] = useState<Record<string, string>>({});
  const [isBatchAuditing, setIsBatchAuditing] = useState(false);
  const [activeCheckId, setActiveCheckId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfBytesCacheRef = useRef<Map<string, Uint8Array>>(new Map());
  const renderedImageCacheRef = useRef<Map<string, RenderedPdfPage>>(new Map());

  const selectedDrawing = drawings.find((d) => d.id === selectedId) ?? null;

  // Material matrix & audit rules are strictly visible/editable only to authenticated admins
  const isAdminAuthenticated = authStatus.authenticated;
  const canEditRules = isAdminAuthenticated;

  useEffect(() => {
    if (!isAdminAuthenticated && activeTab !== 'workbench') {
      setActiveTab('workbench');
    }
  }, [isAdminAuthenticated, activeTab]);

  const showToast = useCallback((text: string, type: 'info' | 'error' = 'info') => {
    setToastMsg({ text, type });
    setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  // Load persisted rules & admin auth state from local server
  const fetchServerConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config/rules');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.materialRules)) {
        setMaterialRules(normalizeMaterialRules(data.materialRules));
      }
      if (Array.isArray(data.coreModuleConfigs)) {
        setCoreModuleConfigs(mergeCoreModuleConfigs(data.coreModuleConfigs));
      }
      if (Array.isArray(data.customRules)) {
        setCustomRules(data.customRules);
      }
      if (data.engineConfig) {
        setEngineConfig(data.engineConfig);
      }
    } catch {
      // Fallback to built-in defaults if server is temporarily unavailable
    }
  }, []);

  const fetchAdminStatus = useCallback(async (token: string | null) => {
    try {
      const res = await fetch('/api/admin/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const status = (await res.json()) as AdminAuthStatus;
      setAuthStatus(status);
      if (!status.authenticated && token) {
        setAdminToken(null);
        try {
          sessionStorage.removeItem(STORAGE_ADMIN_TOKEN_KEY);
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void fetchServerConfig();
    void fetchAdminStatus(adminToken);
  }, [fetchServerConfig, fetchAdminStatus]);

  const handleAuthUpdated = (token: string | null, status: AdminAuthStatus) => {
    setAdminToken(token);
    setAuthStatus(status);
    try {
      if (token) sessionStorage.setItem(STORAGE_ADMIN_TOKEN_KEY, token);
      else sessionStorage.removeItem(STORAGE_ADMIN_TOKEN_KEY);
    } catch {
      // ignore
    }
  };

  // Apply and persist light/dark/system theme preference
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_THEME_MODE_KEY, themeMode);
    } catch {
      // Ignore storage errors
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const isDark = themeMode === 'dark' || (themeMode === 'system' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', isDark);
    };

    applyTheme();
    if (themeMode === 'system') {
      mediaQuery.addEventListener('change', applyTheme);
      return () => mediaQuery.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [themeMode]);

  const persistServerMutation = useCallback(
    async (endpoint: string, body: Record<string, unknown>, successText: string) => {
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setIsAdminModalOpen(true);
        }
        showToast(data?.error || '保存后台规则失败，请检查管理员权限。', 'error');
        await fetchServerConfig();
        return false;
      }
      showToast(successText, 'info');
      return true;
    },
    [adminToken, fetchServerConfig, showToast],
  );

  // Persist rules to server and deterministically re-evaluate already-audited reports
  const handleMaterialRulesChange = useCallback(
    (nextRules: MaterialRule[]) => {
      const normalized = normalizeMaterialRules(nextRules);
      setMaterialRules(normalized);
      void persistServerMutation(
        '/api/config/materials',
        { materialRules: normalized },
        '材质工艺规范已保存至服务端规则库',
      );
      setDrawings((prev) =>
        prev.map((d) => {
          if (!d.report) return d;
          const updated = evaluateAuditReport({
            fileName: d.fileName,
            requestedCategory: d.requestedCategory,
            auditMode,
            extraction: d.report.extraction,
            materialRules: normalized,
            customRules,
            coreModuleConfigs,
            preserveManualChecks: d.report.checks,
          });
          return {
            ...d,
            report: {
              ...updated,
              manualSignOff: d.report.manualSignOff,
              engineUsed: d.report.engineUsed,
              durationMs: d.report.durationMs,
            },
          };
        }),
      );
    },
    [auditMode, coreModuleConfigs, customRules, persistServerMutation],
  );

  const handleAuditModeChange = useCallback(
    (nextMode: AuditMode) => {
      setAuditMode(nextMode);
      setDrawings((prev) =>
        prev.map((d) => {
          if (!d.report) return d;
          const updated = evaluateAuditReport({
            fileName: d.fileName,
            requestedCategory: d.requestedCategory,
            auditMode: nextMode,
            extraction: d.report.extraction,
            materialRules,
            customRules,
            coreModuleConfigs,
            preserveManualChecks: d.report.checks,
          });
          return {
            ...d,
            report: {
              ...updated,
              manualSignOff: d.report.manualSignOff,
              engineUsed: d.report.engineUsed,
              durationMs: d.report.durationMs,
            },
          };
        }),
      );
    },
    [coreModuleConfigs, customRules, materialRules],
  );

  const handleCoreModuleConfigsChange = useCallback(
    (nextConfigs: CoreModuleConfig[]) => {
      const merged = mergeCoreModuleConfigs(nextConfigs);
      setCoreModuleConfigs(merged);
      void persistServerMutation(
        '/api/config/core-modules',
        { coreModuleConfigs: merged },
        '核心审图模块配置已保存至服务端',
      );
      setDrawings((prev) =>
        prev.map((d) => {
          if (!d.report) return d;
          const updated = evaluateAuditReport({
            fileName: d.fileName,
            requestedCategory: d.requestedCategory,
            auditMode,
            extraction: d.report.extraction,
            materialRules,
            customRules,
            coreModuleConfigs: merged,
            preserveManualChecks: d.report.checks,
          });
          return {
            ...d,
            report: {
              ...updated,
              manualSignOff: d.report.manualSignOff,
              engineUsed: d.report.engineUsed,
              durationMs: d.report.durationMs,
            },
          };
        }),
      );
    },
    [auditMode, customRules, materialRules, persistServerMutation],
  );

  const handleCustomRulesChange = useCallback(
    (nextRules: CustomAuditRule[]) => {
      setCustomRules(nextRules);
      void persistServerMutation(
        '/api/config/custom-rules',
        { customRules: nextRules },
        '自定义扩展审图规则已保存至服务端',
      );
    },
    [persistServerMutation],
  );

  const ensurePdfBytes = useCallback(async (item: DrawingItem): Promise<Uint8Array> => {
    const cached = pdfBytesCacheRef.current.get(item.id);
    if (cached) return cached;
    if (item.pdfBytes) {
      pdfBytesCacheRef.current.set(item.id, item.pdfBytes);
      return item.pdfBytes;
    }
    throw new Error('找不到该 PDF 图纸的文件内容');
  }, []);

  const ensureRenderedPage = useCallback(
    async (item: DrawingItem, pageNumber = 1): Promise<RenderedPdfPage> => {
      const cacheKey = `${item.id}:p${pageNumber}`;
      const cached = renderedImageCacheRef.current.get(cacheKey);
      if (cached) return cached;
      const bytes = await ensurePdfBytes(item);
      const page = await renderPdfToPng(bytes, pageNumber);
      renderedImageCacheRef.current.set(cacheKey, page);
      if (pageNumber === 1) {
        setDrawings((prev) =>
          prev.map((d) => (d.id === item.id && !d.thumbnailUrl ? { ...d, thumbnailUrl: page.imageDataUrl } : d)),
        );
      }
      return page;
    },
    [ensurePdfBytes],
  );

  const renderDrawingPage = useCallback(
    async (item: DrawingItem, pageNumber = 1) => {
      setIsRenderingPdf(true);
      setRenderError(null);
      setActiveCheckId(null);
      try {
        const page = await ensureRenderedPage(item, pageNumber);
        setRenderedPage(page);
      } catch (err: any) {
        setRenderError(err?.message || 'PDF 渲染失败');
        setRenderedPage(null);
      } finally {
        setIsRenderingPdf(false);
      }
    },
    [ensureRenderedPage],
  );

  useEffect(() => {
    if (selectedDrawing) {
      void renderDrawingPage(selectedDrawing, 1);
    } else {
      setRenderedPage(null);
    }
  }, [selectedId, renderDrawingPage]);

  // Run automated audit via streaming NDJSON endpoint
  const auditSingleDrawing = useCallback(
    async (item: DrawingItem) => {
      setAuditingIds((prev) => ({ ...prev, [item.id]: true }));
      setAuditProgressMap((prev) => ({ ...prev, [item.id]: '正在准备高清工程图与标题栏局部图...' }));
      setDrawings((prev) =>
        prev.map((d) => (d.id === item.id ? { ...d, error: null } : d)),
      );
      try {
        const [bytes, page] = await Promise.all([
          ensurePdfBytes(item),
          ensureRenderedPage(item, 1),
        ]);
        const pdfBase64 = uint8ArrayToBase64(bytes);

        const response = await fetch('/api/audit/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: item.fileName,
            pdfBase64,
            renderedImageBase64: page.aiImageBase64,
            renderedImageMime: page.aiImageMime,
            partCategory: item.requestedCategory,
            auditMode,
            materialRules,
            customRules,
            coreModuleConfigs,
          }),
        });

        if (!response.ok || !response.body) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.error || `审图请求失败 (${response.status})`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let serverReport: AuditReport | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const evt = JSON.parse(trimmed);
            if (evt.type === 'progress' && evt.message) {
              setAuditProgressMap((prev) => ({ ...prev, [item.id]: String(evt.message) }));
            } else if (evt.type === 'error') {
              throw new Error(evt.error || '审图引擎处理失败');
            } else if (evt.type === 'result' && evt.report) {
              serverReport = evt.report as AuditReport;
            }
          }
        }

        if (!serverReport) {
          throw new Error('审图服务未返回审核报告');
        }

        setDrawings((prev) =>
          prev.map((d) => {
            if (d.id !== item.id) return d;
            const prevManual = (d.report?.checks ?? []).filter((c) => c.isManual);
            const merged =
              prevManual.length > 0
                ? recalculateReportCounters({
                    ...serverReport!,
                    checks: [...serverReport!.checks, ...prevManual],
                  })
                : serverReport!;
            return { ...d, report: merged, error: null };
          }),
        );
      } catch (err: any) {
        const message = err?.message || '自动审图请求发生异常';
        setDrawings((prev) =>
          prev.map((d) => (d.id === item.id ? { ...d, error: message } : d)),
        );
      } finally {
        setAuditingIds((prev) => ({ ...prev, [item.id]: false }));
        setAuditProgressMap((prev) => {
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
      }
    },
    [auditMode, coreModuleConfigs, customRules, ensurePdfBytes, ensureRenderedPage, materialRules],
  );

  const handleRunCurrentAudit = useCallback(() => {
    if (selectedDrawing && !auditingIds[selectedDrawing.id]) {
      setIsInspectorOpen(true);
      void auditSingleDrawing(selectedDrawing);
    }
  }, [selectedDrawing, auditingIds, auditSingleDrawing]);

  const toggleBatchSelection = useCallback(
    (id: string) => {
      setBatchSelectedIds((prev) => {
        if (prev.includes(id)) {
          return prev.filter((x) => x !== id);
        }
        if (prev.length >= MAX_BATCH_AUDIT) {
          showToast(`单次批量审核最多支持 ${MAX_BATCH_AUDIT} 张图纸，请先取消一张再勾选。`, 'error');
          return prev;
        }
        return [...prev, id];
      });
    },
    [showToast],
  );

  // Batch audit up to 9 drawings concurrently
  const handleBatchAuditAll = async () => {
    if (isBatchAuditing) return;
    const selectedSet = new Set(batchSelectedIds);
    let targets = drawings.filter((d) => selectedSet.has(d.id) && !auditingIds[d.id]);
    if (targets.length === 0) {
      targets = drawings.filter((d) => !d.report && !auditingIds[d.id]).slice(0, MAX_BATCH_AUDIT);
    }
    if (targets.length === 0) {
      showToast('没有待审核的图纸，请先导入或勾选图纸。', 'info');
      return;
    }
    if (targets.length > MAX_BATCH_AUDIT) {
      targets = targets.slice(0, MAX_BATCH_AUDIT);
      showToast(`单次最多同时审核 ${MAX_BATCH_AUDIT} 张，已开始审核前 ${MAX_BATCH_AUDIT} 张。`, 'info');
    } else {
      showToast(`已启动批量并发审图：共 ${targets.length} 张图纸`, 'info');
    }

    if (targets.length > 1) {
      setCanvasViewMode('grid9');
    } else {
      setIsInspectorOpen(true);
    }

    setIsBatchAuditing(true);
    try {
      const configuredConc = engineConfig?.agyCli.maxConcurrency || 3;
      const concurrency = Math.max(1, Math.min(MAX_BATCH_AUDIT, configuredConc, targets.length));
      let cursor = 0;

      const worker = async () => {
        while (cursor < targets.length) {
          const current = targets[cursor++];
          await auditSingleDrawing(current);
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      setIsInspectorOpen(true);
      showToast(`批量审图完成：共处理 ${targets.length} 张图纸`, 'info');
    } finally {
      setIsBatchAuditing(false);
    }
  };

  // Pure manual audit mode: initialize R1-R7 checklist without calling AI
  const handleStartManualReview = () => {
    if (!selectedDrawing) return;
    const category =
      selectedDrawing.requestedCategory !== 'auto' ? selectedDrawing.requestedCategory : 'cnc';

    const manualTemplateChecks: AuditCheckItem[] = coreModuleConfigs
      .filter((m) => m.enabled)
      .map((m) => {
        const applicable =
          m.applicableCategories.length === 0 || m.applicableCategories.includes(category);
        return {
          id: `manual-core-${m.id}-${Date.now()}`,
          ruleCode: m.ruleCode,
          category: 'manual',
          title: m.name,
          status: applicable ? 'warning' : 'na',
          summary: applicable ? `待人工复核：${m.description}` : '当前零件类型不适用',
          details: [],
          highlights: [],
          isManual: true,
          reviewDisposition: 'pending',
        };
      });

    const manualReport = recalculateReportCounters({
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fileName: selectedDrawing.fileName,
      auditedAt: new Date().toISOString(),
      auditMode,
      requestedCategory: selectedDrawing.requestedCategory,
      resolvedCategory: category,
      categoryReason: '纯手动审核模式',
      overallStatus: 'warning',
      passCount: 0,
      failCount: 0,
      warningCount: 0,
      naCount: 0,
      titleBlockIssues: [],
      extraction: createBlankExtraction(),
      checks: manualTemplateChecks,
      engineUsed: '纯手动审核',
      manualSignOff: {
        decision: 'pending',
        reviewer: '',
        note: '',
        signedAt: null,
      },
    });

    setDrawings((prev) =>
      prev.map((d) => (d.id === selectedDrawing.id ? { ...d, report: manualReport, error: null } : d)),
    );
    setIsInspectorOpen(true);
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (fileArray.length === 0) return;

    const newItems: DrawingItem[] = [];
    for (const file of fileArray) {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      pdfBytesCacheRef.current.set(id, bytes);
      newItems.push({
        id,
        fileName: file.name,
        pdfBytes: bytes,
        requestedCategory: 'auto',
        report: null,
        error: null,
      });
    }

    setDrawings((prev) => [...newItems, ...prev]);
    setSelectedId(newItems[0].id);
    setActiveTab('workbench');

    // Auto-select newly added drawings into the batch (up to MAX_BATCH_AUDIT = 9)
    setBatchSelectedIds((prev) => {
      const merged = [...newItems.map((i) => i.id), ...prev];
      const unique = Array.from(new Set(merged));
      return unique.slice(0, MAX_BATCH_AUDIT);
    });

    if (newItems.length > MAX_BATCH_AUDIT) {
      showToast(
        `已导入 ${newItems.length} 张图纸，已自动勾选前 ${MAX_BATCH_AUDIT} 张进入本批审核（单批上限 ${MAX_BATCH_AUDIT} 张）。`,
        'info',
      );
    } else if (newItems.length > 1) {
      showToast(`已导入 ${newItems.length} 张图纸，可点击右上角橙色「批审」一键并发审图。`, 'info');
      setCanvasViewMode('grid9');
    } else {
      setCanvasViewMode('single');
    }

    // Background render thumbnails for first 9 newly added drawings so 9-grid view looks sharp
    void (async () => {
      for (const item of newItems.slice(0, MAX_BATCH_AUDIT)) {
        try {
          await ensureRenderedPage(item, 1);
        } catch {
          // Ignore thumbnail pre-render errors
        }
      }
    })();
  };

  const handleCategoryChange = (cat: PartCategory) => {
    if (!selectedDrawing) return;
    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id) return d;
        const nextReport =
          d.report && d.report.engineUsed !== '纯手动审核'
            ? {
                ...evaluateAuditReport({
                  fileName: d.fileName,
                  requestedCategory: cat,
                  auditMode,
                  extraction: d.report.extraction,
                  materialRules,
                  customRules,
                  coreModuleConfigs,
                  preserveManualChecks: d.report.checks,
                }),
                manualSignOff: d.report.manualSignOff,
                engineUsed: d.report.engineUsed,
                durationMs: d.report.durationMs,
              }
            : d.report;
        return { ...d, requestedCategory: cat, report: nextReport };
      }),
    );
  };

  const handleAddManualAnnotation = (payload: NewManualAnnotationPayload) => {
    if (!selectedDrawing) return;
    const manualId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id) return d;
        const existingManualCount = (d.report?.checks ?? []).filter((c) => c.isManual).length;
        const ruleCode = `M${existingManualCount + 1}`;
        const newCheck: AuditCheckItem = {
          id: manualId,
          ruleCode,
          category: 'manual',
          defectCategory: payload.status === 'pass' ? undefined : payload.defectCategory,
          title: payload.status === 'pass' ? '人工确认通过' : payload.defectCategory,
          status: payload.status,
          summary: payload.note,
          details: [],
          isManual: true,
          reviewDisposition: 'verified',
          highlights: [
            {
              id: `hl-${manualId}`,
              label: payload.note,
              defectTag: payload.status === 'pass' ? undefined : payload.defectCategory,
              box: payload.box,
              status: payload.status,
              isManual: true,
            },
          ],
        };

        const baseReport: AuditReport = d.report ?? {
          id: `manual-report-${Date.now()}`,
          fileName: d.fileName,
          auditedAt: new Date().toISOString(),
          auditMode,
          requestedCategory: d.requestedCategory,
          resolvedCategory: d.requestedCategory !== 'auto' ? d.requestedCategory : 'cnc',
          categoryReason: '人工圈选批注',
          overallStatus: 'pass',
          passCount: 0,
          failCount: 0,
          warningCount: 0,
          naCount: 0,
          titleBlockIssues: [],
          extraction: createBlankExtraction(),
          checks: [],
          engineUsed: '纯手动审核',
          manualSignOff: { decision: 'pending', reviewer: '', note: '', signedAt: null },
        };

        const updated = recalculateReportCounters({
          ...baseReport,
          checks: [...baseReport.checks, newCheck],
        });
        return { ...d, report: updated };
      }),
    );
    setActiveCheckId(manualId);
  };

  const handleUpdateCheck = (checkId: string, patch: CheckEditPatch) => {
    if (!selectedDrawing) return;
    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id || !d.report) return d;
        const nextChecks = d.report.checks.map((c) => {
          if (c.id !== checkId) return c;
          return {
            ...c,
            status: patch.status,
            defectCategory: patch.defectCategory,
            summary: patch.summary,
            suggestion: patch.suggestion,
            isManuallyEdited: !c.isManual,
            reviewDisposition: 'verified' as const,
            highlights: c.highlights.map((h) => ({
              ...h,
              status: patch.status,
              defectTag: patch.defectCategory,
              label: c.isManual ? patch.summary : h.label,
            })),
          };
        });
        return {
          ...d,
          report: recalculateReportCounters({
            ...d.report,
            checks: nextChecks,
          }),
        };
      }),
    );
  };

  const handleSetDisposition = (checkId: string, disposition: CheckReviewDisposition) => {
    if (!selectedDrawing) return;
    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id || !d.report) return d;
        const nextChecks = d.report.checks.map((c) =>
          c.id === checkId ? { ...c, reviewDisposition: disposition } : c,
        );
        return {
          ...d,
          report: recalculateReportCounters({
            ...d.report,
            checks: nextChecks,
          }),
        };
      }),
    );
  };

  const handleUpdateSignOff = (signOff: ManualSignOff) => {
    if (!selectedDrawing || !selectedDrawing.report) return;
    const reportId = selectedDrawing.report.id;
    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id || !d.report) return d;
        return {
          ...d,
          report: {
            ...d.report,
            manualSignOff: signOff,
          },
        };
      }),
    );
    void fetch(`/api/history/${encodeURIComponent(reportId)}/signoff`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(signOff),
    }).catch(() => {});
    showToast(`人工签核已保存：${SIGN_OFF_LABELS[signOff.decision]}`, 'info');
  };

  const handleDeleteCheck = (checkId: string) => {
    if (!selectedDrawing) return;
    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id || !d.report) return d;
        const nextChecks = d.report.checks.filter((c) => c.id !== checkId);
        return {
          ...d,
          report: recalculateReportCounters({
            ...d.report,
            checks: nextChecks,
          }),
        };
      }),
    );
    if (activeCheckId === checkId) setActiveCheckId(null);
  };

  // Global keyboard shortcuts: ArrowUp/ArrowDown switch drawings, Ctrl+Enter audits active drawing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'workbench' || isAdminModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleRunCurrentAudit();
        return;
      }
      if (drawings.length > 1 && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const idx = drawings.findIndex((d) => d.id === selectedId);
        if (idx === -1) return;
        e.preventDefault();
        const nextIdx =
          e.key === 'ArrowDown'
            ? Math.min(drawings.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        setSelectedId(drawings[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, isAdminModalOpen, drawings, selectedId, handleRunCurrentAudit]);

  const clearCachesForIds = (ids: string[]) => {
    for (const id of ids) {
      pdfBytesCacheRef.current.delete(id);
      for (const key of Array.from(renderedImageCacheRef.current.keys())) {
        if (key.startsWith(`${id}:`)) {
          renderedImageCacheRef.current.delete(key);
        }
      }
    }
  };

  const handleRemoveDrawing = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    clearCachesForIds([id]);
    setBatchSelectedIds((prev) => prev.filter((x) => x !== id));
    setDrawings((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (selectedId === id) {
        setSelectedId(next.length > 0 ? next[0].id : '');
      }
      return next;
    });
  };

  const handleClearAllDrawings = () => {
    if (drawings.length === 0) return;
    clearCachesForIds(drawings.map((d) => d.id));
    setBatchSelectedIds([]);
    setDrawings([]);
    setSelectedId('');
    setRenderedPage(null);
    setActiveCheckId(null);
    setCanvasViewMode('single');
  };

  const handleDrop: React.DragEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files?.length) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const batchSelectedSet = useMemo(() => new Set(batchSelectedIds), [batchSelectedIds]);

  const batchTargetCount = useMemo(() => {
    const checked = drawings.filter((d) => batchSelectedSet.has(d.id)).length;
    if (checked > 0) return Math.min(MAX_BATCH_AUDIT, checked);
    return Math.min(MAX_BATCH_AUDIT, drawings.filter((d) => !d.report).length);
  }, [drawings, batchSelectedSet]);

  const gridItems = useMemo<GridDrawingSummary[]>(
    () =>
      drawings.map((d) => ({
        id: d.id,
        fileName: d.fileName,
        requestedCategory: d.requestedCategory,
        report: d.report,
        error: d.error,
        thumbnailUrl: d.thumbnailUrl,
        isAuditing: Boolean(auditingIds[d.id]),
        progressMessage: auditProgressMap[d.id],
        isBatchChecked: batchSelectedSet.has(d.id),
      })),
    [drawings, auditingIds, auditProgressMap, batchSelectedSet],
  );

  const renderItemStatus = (item: DrawingItem) => {
    if (auditingIds[item.id]) {
      return <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />;
    }
    if (item.error) {
      return <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />;
    }
    if (!item.report) {
      return <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">待审</span>;
    }
    if (item.report.manualSignOff?.decision === 'approved') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />;
    }
    if (item.report.overallStatus === 'pass') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />;
    }
    if (item.report.overallStatus === 'fail') {
      return <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />;
    }
    return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
  };

  const activeEngineLabel =
    ENGINE_SHORT_LABELS[engineConfig?.activeEngine || 'agy-cli'] || 'agy CLI';

  const openAdminModal = (tab: 'auth' | 'engine' | 'snapshots' = 'auth') => {
    setAdminModalInitialTab(tab);
    setIsAdminModalOpen(true);
  };

  return (
    <div className="min-h-screen h-screen flex bg-[#F4F5F7] dark:bg-[#0D1017] text-slate-900 dark:text-slate-100 overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Leftmost 66px Obsidian Rail (iOS Squircle Corners · Restrained 3-Tone Palette) */}
      <nav
        aria-label="主导航"
        className="w-[66px] shrink-0 bg-[#14171F] dark:bg-[#090B10] border-r border-white/[0.08] flex flex-col items-center justify-between py-3 z-30 select-none"
      >
        <div className="flex flex-col items-center gap-2 w-full">
          {/* Mi-Home Inspired Tech Minimalist ST Brand Emblem */}
          <button
            type="button"
            onClick={() => setActiveTab('workbench')}
            title="审图 ST · 加工件 PDF 快捷审图工作台"
            className="w-10 h-10 rounded-[12px] overflow-hidden cursor-pointer flat-btn hover:brightness-105 mb-1.5"
          >
            <BrandLogoST className="w-10 h-10" />
          </button>

          {/* Workbench Entry (Always Visible) */}
          <button
            type="button"
            onClick={() => setActiveTab('workbench')}
            title="图纸审核工作台"
            className={`relative w-12 h-12 rounded-[15px] flex flex-col items-center justify-center gap-1 cursor-pointer flat-btn ${
              activeTab === 'workbench'
                ? 'bg-white/[0.14] text-white ring-1 ring-[#FF6900]/70'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {activeTab === 'workbench' && (
              <span className="absolute -left-2 top-3 bottom-3 w-[3px] rounded-r-full bg-[#FF6900]" />
            )}
            <IconReviewBlueprint className="w-[21px] h-[21px]" />
            <span className="text-[10px] leading-none font-semibold">审图</span>
          </button>

          {/* Admin-Only Background Modules (Strictly Hidden for Normal Users) */}
          {isAdminAuthenticated && (
            <>
              <div className="w-7 h-px bg-white/10 my-1" />
              <span className="text-[9px] font-medium text-slate-500 tracking-wider">后台</span>
              {(
                [
                  { id: 'materials', label: '材质', title: '管理员后台：材质工艺规范矩阵', Icon: IconMaterialPalette },
                  { id: 'extensions', label: '规则', title: '管理员后台：审图核心模块与扩展规则', Icon: IconRuleGears },
                ] as const
              ).map(({ id, label, title, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    title={title}
                    className={`relative w-12 h-12 rounded-[15px] flex flex-col items-center justify-center gap-1 cursor-pointer flat-btn ${
                      active
                        ? 'bg-white/[0.14] text-white ring-1 ring-[#FF6900]/70'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    {active && (
                      <span className="absolute -left-2 top-3 bottom-3 w-[3px] rounded-r-full bg-[#FF6900]" />
                    )}
                    <Icon className="w-[21px] h-[21px]" />
                    <span className="text-[10px] leading-none font-semibold">{label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => openAdminModal('engine')}
                title={`管理员后台：AI 审图引擎（当前 ${activeEngineLabel}）`}
                className="flat-btn w-12 h-11 rounded-[15px] flex flex-col items-center justify-center gap-0.5 text-slate-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <IconAiChip className="w-5 h-5" />
                <span className="text-[9px] font-mono leading-none font-semibold uppercase text-slate-300">
                  {engineConfig?.activeEngine === 'gemini-api'
                    ? 'API'
                    : engineConfig?.activeEngine === 'openai-compat'
                      ? 'OAI'
                      : 'agy'}
                </span>
              </button>
            </>
          )}
        </div>

        {/* Bottom System Utilities: Admin Auth + PWA + Explicit 3-Mode Display Switcher */}
        <div className="flex flex-col items-center gap-2 w-full pt-2.5 border-t border-white/10">
          <button
            type="button"
            onClick={() => openAdminModal('auth')}
            title={
              isAdminAuthenticated
                ? '管理员已登录（点击管理口令、引擎或锁定退出后台）'
                : authStatus.initialized
                  ? '管理员后台入口（解锁后可查看并修改材质规范与审图规则）'
                  : '初始化管理员后台密码'
            }
            className={`flat-btn w-12 h-11 rounded-[15px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              isAdminAuthenticated
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/45'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <IconAdminShield className="w-5 h-5" unlocked={isAdminAuthenticated} />
            <span className="text-[10px] leading-none font-medium">
              {isAdminAuthenticated ? '后台' : '管理'}
            </span>
          </button>

          <PWAInstallButton variant="rail" />

          {/* Explicit 3-Mode Theme Switcher (浅色 / 深色 / 跟随系统) */}
          <div
            role="group"
            aria-label="显示模式切换"
            className="w-12 p-1 rounded-[14px] bg-white/[0.06] border border-white/[0.08] flex flex-col gap-0.5"
          >
            {(
              [
                { id: 'light', label: '浅色', Icon: Sun },
                { id: 'dark', label: '深色', Icon: Moon },
                { id: 'system', label: '跟随', Icon: Monitor },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThemeMode(id)}
                  aria-pressed={active}
                  title={`切换到${label}模式`}
                  className={`flat-btn w-full py-1 rounded-[10px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    active
                      ? 'bg-[#FF6900] text-white'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span className="text-[9px] leading-none font-medium">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Workspace Body Container */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
        {/* Non-intrusive iOS Pill Toast */}
        {toastMsg && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 pointer-events-auto">
            <div
              className={`px-4 py-2 text-[12px] font-semibold rounded-full border flex items-center gap-2.5 ${
                toastMsg.type === 'error'
                  ? 'bg-red-600 text-white border-red-500'
                  : 'bg-[#14171F] text-white border-white/15'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  toastMsg.type === 'error' ? 'bg-white' : 'bg-[#FF6900]'
                }`}
              />
              <span>{toastMsg.text}</span>
              <button
                type="button"
                onClick={() => setToastMsg(null)}
                className="text-[11px] text-white/70 hover:text-white cursor-pointer"
              >
                关闭
              </button>
            </div>
          </div>
        )}

        {/* Main Content Area: Workbench */}
        {activeTab === 'workbench' && (
          <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
            {/* Compact Collapsible Left Drawing Queue (210px · Sole PDF Upload Entry · Zero Duplicate Buttons) */}
            {isQueueOpen && (
              <aside
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                className={`w-[210px] shrink-0 bg-white dark:bg-[#151923] border-r border-black/[0.07] dark:border-white/[0.08] flex flex-col min-h-0 transition-colors ${
                  isDragOver ? 'ring-2 ring-inset ring-[#FF6900] bg-[#FFF2E8]/40 dark:bg-[#FF6900]/10' : ''
                }`}
              >
                <div className="h-[50px] px-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-1.5 shrink-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="typo-h3 text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      图纸队列
                    </h3>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#FFF2E8] dark:bg-[#FF6900]/20 text-[#FF6900] text-[10px] font-mono font-bold tabular-nums">
                      {drawings.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {drawings.length > 0 && (
                      <button
                        type="button"
                        disabled={isBatchAuditing}
                        onClick={handleClearAllDrawings}
                        className="p-1.5 rounded-[10px] text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 cursor-pointer"
                        title="清空队列"
                        aria-label="清空队列"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsQueueOpen(false)}
                      className="p-1.5 rounded-[10px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-[#1C2230] cursor-pointer"
                      title="收起队列（放大看图）"
                      aria-label="收起队列"
                    >
                      <PanelLeftClose className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Quick Batch Selection Strip (up to 9) */}
                {drawings.length > 0 && (
                  <div className="px-3 py-1.5 border-b border-black/[0.05] dark:border-white/[0.07] bg-[#F7F8FA] dark:bg-[#1C2230]/50 flex items-center justify-between text-[11.5px]">
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      批审 <strong className="text-[#FF6900]">{batchSelectedIds.length}</strong>/9
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (batchSelectedIds.length > 0) {
                          setBatchSelectedIds([]);
                        } else {
                          setBatchSelectedIds(drawings.slice(0, MAX_BATCH_AUDIT).map((d) => d.id));
                        }
                      }}
                      className="text-slate-600 dark:text-slate-300 hover:text-[#FF6900] font-semibold cursor-pointer"
                    >
                      {batchSelectedIds.length > 0 ? '清空勾选' : '选前9张'}
                    </button>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                  {drawings.length === 0 && (
                    <div className="px-2 py-12 text-center">
                      <IconUploadPdf className="w-10 h-10 mx-auto mb-2.5 opacity-90" />
                      <p className="typo-body font-semibold text-slate-700 dark:text-slate-200">
                        队列为空
                      </p>
                      <p className="mt-1 text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        支持多选或拖拽，单批最多并发审 9 张 PDF。
                      </p>
                    </div>
                  )}

                  {drawings.map((item) => {
                    const active = item.id === selectedId;
                    const isChecked = batchSelectedSet.has(item.id);
                    const accentBar = auditingIds[item.id]
                      ? 'bg-[#FF6900]'
                      : item.error || item.report?.overallStatus === 'fail'
                        ? 'bg-red-600'
                        : item.report?.manualSignOff?.decision === 'approved' ||
                            item.report?.overallStatus === 'pass'
                          ? 'bg-emerald-500'
                          : item.report?.overallStatus === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-slate-300 dark:bg-slate-700';

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setSelectedId(item.id);
                          setCanvasViewMode('single');
                          if (item.report) setIsInspectorOpen(true);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(item.id);
                            setCanvasViewMode('single');
                          }
                        }}
                        className={`flat-btn group relative pl-2.5 pr-1.5 py-2 rounded-[14px] border flex items-start gap-2 cursor-pointer overflow-hidden ${
                          active
                            ? 'bg-[#FFF2E8]/75 dark:bg-[#FF6900]/14 border-[#FF6900]/45 text-slate-900 dark:text-white'
                            : 'bg-white dark:bg-[#151923] border-black/[0.06] dark:border-white/[0.07] hover:border-black/[0.14] dark:hover:border-white/[0.16] text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        <span className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full ${accentBar}`} />

                        <input
                          type="checkbox"
                          checked={isChecked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleBatchSelection(item.id)}
                          className="mt-0.5 rounded accent-[#FF6900] cursor-pointer shrink-0"
                          title="勾选加入批量审核（单批最多 9 张）"
                        />

                        <div className="min-w-0 flex-1">
                          <div
                            className="text-[12px] font-mono truncate font-semibold"
                            title={item.fileName}
                          >
                            {item.fileName}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <span className="truncate">
                              {item.report
                                ? PART_CATEGORY_LABELS[item.report.resolvedCategory]
                                : PART_CATEGORY_LABELS[item.requestedCategory]}
                            </span>
                            {item.report && (
                              <>
                                <span>·</span>
                                <span
                                  className={`font-mono tabular-nums font-semibold ${
                                    item.report.manualSignOff?.decision === 'approved' ||
                                    item.report.overallStatus === 'pass'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : item.report.failCount > 0
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {item.report.manualSignOff &&
                                  item.report.manualSignOff.decision !== 'pending'
                                    ? SIGN_OFF_LABELS[item.report.manualSignOff.decision].replace(
                                        '人工复核·',
                                        '',
                                      )
                                    : item.report.failCount > 0
                                      ? `${item.report.failCount}红`
                                      : item.report.warningCount > 0
                                        ? `${item.report.warningCount}复`
                                        : '通过'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 pt-0.5 shrink-0">
                          {renderItemStatus(item)}
                          <button
                            type="button"
                            onClick={(e) => handleRemoveDrawing(item.id, e)}
                            className="p-0.5 rounded-lg text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-600 transition-opacity cursor-pointer"
                            title="移除"
                            aria-label={`移除 ${item.fileName}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Sole Upload Entry (No Duplicate Batch Button Here) */}
                <div className="p-2.5 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-[#0D1017]/50 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ios-btn w-full py-2.5 px-3 bg-[#14171F] hover:bg-[#232836] dark:bg-[#FF6900] dark:hover:bg-[#E85D00] text-white text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <IconUploadPdf className="w-4 h-4 shrink-0" />
                    <span>导入 PDF 图纸</span>
                  </button>
                </div>
              </aside>
            )}

            {/* Center Maximized CAD Viewport / 9-Grid Overview */}
            <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              <CadPdfViewer
                fileName={selectedDrawing?.fileName ?? null}
                renderedPage={renderedPage}
                isRenderingPdf={isRenderingPdf}
                renderError={renderError}
                partCategory={selectedDrawing?.requestedCategory ?? 'auto'}
                onPartCategoryChange={handleCategoryChange}
                auditMode={auditMode}
                onAuditModeChange={handleAuditModeChange}
                isAuditing={Boolean(selectedDrawing && auditingIds[selectedDrawing.id])}
                onRunAudit={handleRunCurrentAudit}
                onStartManualReview={handleStartManualReview}
                report={selectedDrawing?.report ?? null}
                activeCheckId={activeCheckId}
                onSelectCheckId={setActiveCheckId}
                onAddManualAnnotation={handleAddManualAnnotation}
                onDropFiles={(files) => {
                  void handleFilesSelected(files);
                }}
                onPageChange={(page) => {
                  if (selectedDrawing) {
                    void renderDrawingPage(selectedDrawing, page);
                  }
                }}
                isQueueOpen={isQueueOpen}
                onToggleQueue={() => setIsQueueOpen((v) => !v)}
                queueCount={drawings.length}
                isInspectorOpen={isInspectorOpen}
                onToggleInspector={() => setIsInspectorOpen((v) => !v)}
                viewMode={canvasViewMode}
                onViewModeChange={setCanvasViewMode}
                gridItems={gridItems}
                selectedDrawingId={selectedId}
                onSelectGridDrawing={(id) => {
                  setSelectedId(id);
                  setCanvasViewMode('single');
                  const target = drawings.find((d) => d.id === id);
                  if (target?.report) setIsInspectorOpen(true);
                }}
                onToggleBatchCheck={toggleBatchSelection}
                batchTargetCount={batchTargetCount}
                isBatchAuditing={isBatchAuditing}
                onBatchAudit={handleBatchAuditAll}
              />
            </main>

            {/* Compact Right Audit Inspector (Zero Duplicate Audit Trigger) */}
            {isInspectorOpen && (
              <AuditReportPanel
                report={selectedDrawing?.report ?? null}
                isAuditing={Boolean(selectedDrawing && auditingIds[selectedDrawing.id])}
                progressMessage={selectedDrawing ? auditProgressMap[selectedDrawing.id] : null}
                auditError={selectedDrawing?.error ?? null}
                activeCheckId={activeCheckId}
                onSelectCheckId={setActiveCheckId}
                onRunAudit={handleRunCurrentAudit}
                onStartManualReview={handleStartManualReview}
                onUpdateCheck={handleUpdateCheck}
                onSetDisposition={handleSetDisposition}
                onUpdateSignOff={handleUpdateSignOff}
                onDeleteCheck={handleDeleteCheck}
                hasActiveDrawing={Boolean(selectedDrawing && renderedPage)}
              />
            )}
          </div>
        )}

        {activeTab === 'materials' && isAdminAuthenticated && (
          <main className="flex-1 overflow-y-auto stage-contrast-bg">
            <MaterialMatrixView
              materialRules={materialRules}
              onChangeMaterialRules={handleMaterialRulesChange}
              canEdit={canEditRules}
              onRequestAdminUnlock={() => openAdminModal('auth')}
            />
          </main>
        )}

        {activeTab === 'extensions' && isAdminAuthenticated && (
          <main className="flex-1 overflow-y-auto stage-contrast-bg">
            <ExtensionRulesView
              coreModuleConfigs={coreModuleConfigs}
              onChangeCoreModuleConfigs={handleCoreModuleConfigsChange}
              customRules={customRules}
              onChangeCustomRules={handleCustomRulesChange}
              canEdit={canEditRules}
              onRequestAdminUnlock={() => openAdminModal('auth')}
            />
          </main>
        )}
      </div>

      <AdminAuthModal
        isOpen={isAdminModalOpen}
        initialTab={adminModalInitialTab}
        onClose={() => setIsAdminModalOpen(false)}
        authStatus={authStatus}
        adminToken={adminToken}
        engineConfig={engineConfig}
        onAuthUpdated={handleAuthUpdated}
        onOpenAdminPage={(page) => {
          setActiveTab(page);
          setIsAdminModalOpen(false);
        }}
        onEngineSaved={(next) => {
          setEngineConfig(next);
          showToast(
            `AI 审图引擎已切换为 ${ENGINE_SHORT_LABELS[next.activeEngine] || next.activeEngine}`,
            'info',
          );
        }}
        onRulesRestored={async () => {
          await fetchServerConfig();
          showToast('已从历史快照回滚规则', 'info');
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
