import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Layers,
  Loader2,
  Monitor,
  Moon,
  Sun,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  AuditCheckItem,
  AuditMode,
  AuditReport,
  CoreModuleConfig,
  CustomAuditRule,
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
import { renderPdfToPng, RenderedPdfPage, uint8ArrayToBase64 } from './utils/pdfUtils';
import { CadPdfViewer, NewManualAnnotationPayload } from './components/CadPdfViewer';
import { AuditReportPanel, CheckEditPatch } from './components/AuditReportPanel';
import { MaterialMatrixView } from './components/MaterialMatrixView';
import { ExtensionRulesView } from './components/ExtensionRulesView';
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
}

const STORAGE_MATERIALS_KEY = 'mech_audit_material_rules_v1';
const STORAGE_CUSTOM_RULES_KEY = 'mech_audit_custom_rules_v1';
const STORAGE_CORE_MODULES_KEY = 'mech_audit_core_modules_v1';
const STORAGE_THEME_MODE_KEY = 'mech_audit_theme_mode_v1';

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as unknown as T) : fallback;
  } catch {
    return fallback;
  }
}

function loadStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_THEME_MODE_KEY);
    if (raw === 'system' || raw === 'dark' || raw === 'light') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('workbench');
  const [auditMode, setAuditMode] = useState<AuditMode>('standard');
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadStoredThemeMode);

  const [materialRules, setMaterialRules] = useState<MaterialRule[]>(() =>
    normalizeMaterialRules(loadStoredJson(STORAGE_MATERIALS_KEY, DEFAULT_MATERIAL_RULES)),
  );
  const [customRules, setCustomRules] = useState<CustomAuditRule[]>(() =>
    loadStoredJson(STORAGE_CUSTOM_RULES_KEY, DEFAULT_CUSTOM_RULES),
  );
  const [coreModuleConfigs, setCoreModuleConfigs] = useState<CoreModuleConfig[]>(() =>
    mergeCoreModuleConfigs(loadStoredJson(STORAGE_CORE_MODULES_KEY, DEFAULT_CORE_MODULE_CONFIGS)),
  );

  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [renderedPage, setRenderedPage] = useState<RenderedPdfPage | null>(null);
  const [isRenderingPdf, setIsRenderingPdf] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [auditingIds, setAuditingIds] = useState<Record<string, boolean>>({});
  const [isBatchAuditing, setIsBatchAuditing] = useState(false);
  const [activeCheckId, setActiveCheckId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfBytesCacheRef = useRef<Map<string, Uint8Array>>(new Map());
  const renderedImageCacheRef = useRef<Map<string, RenderedPdfPage>>(new Map());

  const selectedDrawing = drawings.find((d) => d.id === selectedId) ?? null;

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

  // Persist rules to localStorage and deterministically re-evaluate already-audited reports
  const handleMaterialRulesChange = useCallback(
    (nextRules: MaterialRule[]) => {
      setMaterialRules(nextRules);
      try {
        localStorage.setItem(STORAGE_MATERIALS_KEY, JSON.stringify(nextRules));
      } catch {
        // Ignore quota errors
      }
      setDrawings((prev) =>
        prev.map((d) => {
          if (!d.report) return d;
          const updated = evaluateAuditReport({
            fileName: d.fileName,
            requestedCategory: d.requestedCategory,
            auditMode,
            extraction: d.report.extraction,
            materialRules: nextRules,
            customRules,
            coreModuleConfigs,
            preserveManualChecks: d.report.checks,
          });
          return { ...d, report: updated };
        }),
      );
    },
    [auditMode, coreModuleConfigs, customRules],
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
          return { ...d, report: updated };
        }),
      );
    },
    [coreModuleConfigs, customRules, materialRules],
  );

  const handleCoreModuleConfigsChange = useCallback(
    (nextConfigs: CoreModuleConfig[]) => {
      const merged = mergeCoreModuleConfigs(nextConfigs);
      setCoreModuleConfigs(merged);
      try {
        localStorage.setItem(STORAGE_CORE_MODULES_KEY, JSON.stringify(merged));
      } catch {
        // Ignore quota errors
      }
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
          return { ...d, report: updated };
        }),
      );
    },
    [auditMode, customRules, materialRules],
  );

  const handleCustomRulesChange = useCallback((nextRules: CustomAuditRule[]) => {
    setCustomRules(nextRules);
    try {
      localStorage.setItem(STORAGE_CUSTOM_RULES_KEY, JSON.stringify(nextRules));
    } catch {
      // Ignore quota errors
    }
  }, []);

  // Load PDF bytes for a drawing from memory cache
  const ensurePdfBytes = useCallback(async (item: DrawingItem): Promise<Uint8Array> => {
    const cached = pdfBytesCacheRef.current.get(item.id);
    if (cached) return cached;
    if (item.pdfBytes) {
      pdfBytesCacheRef.current.set(item.id, item.pdfBytes);
      return item.pdfBytes;
    }
    throw new Error('找不到该 PDF 图纸的文件内容');
  }, []);

  // Render active drawing page whenever selectedId changes
  const renderDrawingPage = useCallback(
    async (item: DrawingItem, pageNumber = 1) => {
      setIsRenderingPdf(true);
      setRenderError(null);
      setActiveCheckId(null);
      try {
        const cacheKey = `${item.id}:p${pageNumber}`;
        const cachedPage = renderedImageCacheRef.current.get(cacheKey);
        if (cachedPage) {
          setRenderedPage(cachedPage);
          setIsRenderingPdf(false);
          return;
        }
        const bytes = await ensurePdfBytes(item);
        const page = await renderPdfToPng(bytes, pageNumber);
        renderedImageCacheRef.current.set(cacheKey, page);
        setRenderedPage(page);
      } catch (err: any) {
        setRenderError(err?.message || 'PDF 渲染失败');
        setRenderedPage(null);
      } finally {
        setIsRenderingPdf(false);
      }
    },
    [ensurePdfBytes],
  );

  useEffect(() => {
    if (selectedDrawing) {
      void renderDrawingPage(selectedDrawing, 1);
    } else {
      setRenderedPage(null);
    }
  }, [selectedId, renderDrawingPage]);

  // Run automated audit on a specific drawing
  const auditSingleDrawing = useCallback(
    async (item: DrawingItem) => {
      setAuditingIds((prev) => ({ ...prev, [item.id]: true }));
      setDrawings((prev) =>
        prev.map((d) => (d.id === item.id ? { ...d, error: null } : d)),
      );
      try {
        const bytes = await ensurePdfBytes(item);
        const pdfBase64 = uint8ArrayToBase64(bytes);

        const response = await fetch('/api/audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: item.fileName,
            pdfBase64,
            partCategory: item.requestedCategory,
            auditMode,
            materialRules,
            customRules,
            coreModuleConfigs,
          }),
        });

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || `审图请求失败 (${response.status})`);
        }

        setDrawings((prev) =>
          prev.map((d) => {
            if (d.id !== item.id) return d;
            const prevManual = (d.report?.checks ?? []).filter((c) => c.isManual);
            const serverReport = payload as AuditReport;
            const merged =
              prevManual.length > 0
                ? recalculateReportCounters({
                    ...serverReport,
                    checks: [...serverReport.checks, ...prevManual],
                  })
                : serverReport;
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
      }
    },
    [auditMode, coreModuleConfigs, customRules, ensurePdfBytes, materialRules],
  );

  const handleRunCurrentAudit = () => {
    if (selectedDrawing) {
      void auditSingleDrawing(selectedDrawing);
    }
  };

  const handleBatchAuditAll = async () => {
    if (isBatchAuditing) return;
    setIsBatchAuditing(true);
    try {
      const pending = drawings.filter((d) => !d.report);
      for (let idx = 0; idx < pending.length; idx++) {
        await auditSingleDrawing(pending[idx]);
        if (idx < pending.length - 1) {
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    } finally {
      setIsBatchAuditing(false);
    }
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
  };

  const handleCategoryChange = (cat: PartCategory) => {
    if (!selectedDrawing) return;
    setDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== selectedDrawing.id) return d;
        const nextReport = d.report
          ? evaluateAuditReport({
              fileName: d.fileName,
              requestedCategory: cat,
              auditMode,
              extraction: d.report.extraction,
              materialRules,
              customRules,
              coreModuleConfigs,
              preserveManualChecks: d.report.checks,
            })
          : null;
        return { ...d, requestedCategory: cat, report: nextReport };
      }),
    );
  };

  // Manual box annotation creation on current drawing (works even before running AI audit)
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
          resolvedCategory:
            d.requestedCategory !== 'auto' ? d.requestedCategory : 'cnc',
          categoryReason: '人工圈选批注',
          overallStatus: 'pass',
          passCount: 0,
          failCount: 0,
          warningCount: 0,
          naCount: 0,
          titleBlockIssues: [],
          extraction: {
            detectedCategory: 'cnc',
            categoryReason: '人工圈选批注',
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
          },
          checks: [],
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

  // Manual override of any AI-generated or manual check item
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
    setDrawings([]);
    setSelectedId('');
    setRenderedPage(null);
    setActiveCheckId(null);
  };

  const handleDrop: React.DragEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files?.length) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const unauditedCount = drawings.filter((d) => !d.report).length;

  const renderItemStatus = (item: DrawingItem) => {
    if (auditingIds[item.id]) {
      return <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 dark:text-blue-400 shrink-0" />;
    }
    if (item.error) {
      return <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />;
    }
    if (!item.report) {
      return <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">待审</span>;
    }
    if (item.report.overallStatus === 'pass') {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />;
    }
    if (item.report.overallStatus === 'fail') {
      return <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />;
    }
    return <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
  };

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#F4F6FB] dark:bg-[#111318] text-slate-900 dark:text-slate-100 overflow-hidden transition-colors duration-200">
      {/* Single Global Hidden PDF File Input (triggered solely from Left Sidebar) */}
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

      {/* Material Design 3 Top App Bar (Strict 3-Zone Contract) */}
      <header className="h-14 px-6 bg-white dark:bg-[#171A21] border-b border-[#DCE1EC] dark:border-[#2E3444] m3-elev-1 z-20 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('workbench')}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          机械设计PDF快捷审图
        </button>

        {/* Zone 2: Clean single-line Material navigation tabs */}
        <nav className="flex items-center gap-7 text-sm font-medium">
          {(
            [
              { id: 'workbench', label: '图纸审核' },
              { id: 'materials', label: '材质工艺规范' },
              { id: 'extensions', label: '扩展审图接口' },
            ] as const
          ).map((nav) => {
            const active = activeTab === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setActiveTab(nav.id)}
                className={`relative py-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#1A56DB] dark:text-[#82B1FF] font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {nav.label}
                {active && (
                  <span className="absolute bottom-0 left-1 right-1 h-[3px] rounded-t-full bg-[#1A56DB] dark:bg-[#82B1FF]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Desktop PWA Install Action + Material Design 3 Display Mode Selector */}
        <div className="flex items-center gap-2.5 shrink-0">
          <PWAInstallButton />
          <div
            role="group"
            aria-label="显示模式"
            className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] shrink-0"
          >
            {(
              [
                { id: 'system', label: '跟随系统', Icon: Monitor },
                { id: 'dark', label: '深色', Icon: Moon },
                { id: 'light', label: '浅色', Icon: Sun },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setThemeMode(id)}
                  aria-pressed={active}
                  className={`m3-interactive inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#2A3142] text-[#1A56DB] dark:text-[#A8C7FA] m3-elev-1'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/50 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      {activeTab === 'workbench' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Drawing Queue Rail (Sole PDF Upload Entry) */}
          <aside
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`w-full lg:w-[272px] shrink-0 bg-[#F8F9FD] dark:bg-[#171A21] border-b lg:border-b-0 lg:border-r border-[#DCE1EC] dark:border-[#2E3444] flex flex-col min-h-0 transition-colors ${
              isDragOver ? 'ring-2 ring-inset ring-[#1A56DB] dark:ring-[#82B1FF] bg-[#D8E5FF]/40 dark:bg-[#1B386E]/30' : ''
            }`}
          >
            {/* Queue Actions Header */}
            <div className="px-4 py-3.5 border-b border-[#DCE1EC] dark:border-[#2E3444] flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                审图任务列表
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={isBatchAuditing || unauditedCount === 0}
                  onClick={handleBatchAuditAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1A56DB] dark:text-[#82B1FF] hover:text-blue-800 dark:hover:text-blue-300 disabled:text-slate-400 dark:disabled:text-slate-600 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isBatchAuditing ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Layers className="w-3 h-3" />
                  )}
                  <span>{isBatchAuditing ? '审核中...' : `批量审核 (${unauditedCount})`}</span>
                </button>
                {drawings.length > 0 && (
                  <button
                    type="button"
                    disabled={isBatchAuditing}
                    onClick={handleClearAllDrawings}
                    className="inline-flex items-center gap-0.5 text-xs text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                    title="清空审图任务列表"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>清空</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Drawing Lists */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {/* Empty Queue State */}
              {drawings.length === 0 && (
                <div className="px-3 py-10 text-center">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    当前审图列表为空
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    请点击下方上传入口或直接拖拽本地 PDF 图纸导入。
                  </p>
                </div>
              )}

              {/* Uploaded Drawings (Material Design 3 Navigation Items) */}
              {drawings.map((item) => {
                const active = item.id === selectedId;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                    className={`m3-interactive group px-3 py-2.5 rounded-xl flex items-start justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-[#D8E5FF]/85 dark:bg-[#1B386E]/80 text-[#0C2D73] dark:text-[#D8E5FF] m3-elev-1'
                        : 'hover:bg-[#E6EAF3]/75 dark:hover:bg-[#262B38]/80 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <FileText
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active
                              ? 'text-[#1A56DB] dark:text-[#82B1FF]'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <div
                          className={`text-xs font-mono truncate ${
                            active
                              ? 'font-semibold text-[#0C2D73] dark:text-[#E8F0FE]'
                              : 'font-medium text-slate-900 dark:text-slate-100'
                          }`}
                          title={item.fileName}
                        >
                          {item.fileName}
                        </div>
                      </div>
                      <div className="mt-0.5 pl-5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span>
                          {item.report
                            ? PART_CATEGORY_LABELS[item.report.resolvedCategory]
                            : PART_CATEGORY_LABELS[item.requestedCategory]}
                        </span>
                        {item.report && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {item.report.failCount > 0
                                ? `${item.report.failCount}项红区`
                                : item.report.warningCount > 0
                                  ? `${item.report.warningCount}项复核`
                                  : '绿区通过'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 pt-0.5 shrink-0">
                      {renderItemStatus(item)}
                      <button
                        type="button"
                        onClick={(e) => handleRemoveDrawing(item.id, e)}
                        className="p-0.5 text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                        title="移除此图纸"
                        aria-label={`移除 ${item.fileName}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Sole PDF Upload Entry (Material Design 3 Elevated Filled Button + Drag Hint) */}
            <div className="p-3.5 border-t border-[#DCE1EC] dark:border-[#2E3444] bg-[#EEF1F8]/70 dark:bg-[#1D212B]/80 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="m3-interactive w-full py-2.5 px-4 bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] text-white rounded-xl text-xs font-medium m3-elev-2 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>上传或拖拽 PDF 图纸</span>
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                支持单张或批量选择，可直接拖入列表
              </p>
            </div>
          </aside>

          {/* Center Interactive CAD Viewer + Bottom CAD Conclusion Dock */}
          <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 min-h-0 min-w-0 flex flex-col">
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
              />
            </div>

            {/* Bottom CAD-Style Audit Conclusion Prompt Dock */}
            <AuditReportPanel
              report={selectedDrawing?.report ?? null}
              isAuditing={Boolean(selectedDrawing && auditingIds[selectedDrawing.id])}
              auditError={selectedDrawing?.error ?? null}
              activeCheckId={activeCheckId}
              onSelectCheckId={setActiveCheckId}
              onRunAudit={handleRunCurrentAudit}
              onUpdateCheck={handleUpdateCheck}
              onDeleteCheck={handleDeleteCheck}
              hasActiveDrawing={Boolean(selectedDrawing && renderedPage)}
            />
          </main>
        </div>
      )}

      {activeTab === 'materials' && (
        <main className="flex-1 overflow-y-auto bg-[#F4F6FB] dark:bg-[#111318]">
          <MaterialMatrixView
            materialRules={materialRules}
            onChangeMaterialRules={handleMaterialRulesChange}
          />
        </main>
      )}

      {activeTab === 'extensions' && (
        <main className="flex-1 overflow-y-auto bg-[#F4F6FB] dark:bg-[#111318]">
          <ExtensionRulesView
            coreModuleConfigs={coreModuleConfigs}
            onChangeCoreModuleConfigs={handleCoreModuleConfigsChange}
            customRules={customRules}
            onChangeCustomRules={handleCustomRulesChange}
          />
        </main>
      )}
      <OfflineIndicator />
    </div>
  );
}
