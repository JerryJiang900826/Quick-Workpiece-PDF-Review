import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipboardCheck,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import {
  AuditCheckItem,
  AuditMode,
  AuditReport,
  PartCategory,
} from './shared/auditTypes';
import { recalculateReportCounters } from './shared/ruleEngine';
import {
  renderPdfThumbnail,
  renderPdfToPng,
  RenderedPdfPage,
  uint8ArrayToBase64,
} from './utils/pdfUtils';
import {
  AdminAuthError,
  checkAdminSession,
  clearAdminToken,
  getStoredAdminToken,
  reEvaluateOnServer,
  storeAdminToken,
} from './utils/adminApi';
import { CadPdfViewer, NewManualAnnotationPayload } from './components/CadPdfViewer';
import { AuditReportPanel, CheckEditPatch } from './components/AuditReportPanel';
import { DrawingQueueTray, MAX_QUEUE } from './components/DrawingQueueTray';
import { AdminView } from './components/AdminView';
import { AdminLoginDialog } from './components/AdminLoginDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { APP_VERSION } from './version';

type ActiveView = 'audit' | 'admin';
type ThemeMode = 'system' | 'dark' | 'light';

interface DrawingItem {
  id: string;
  fileName: string;
  pdfBytes: Uint8Array;
  requestedCategory: PartCategory;
  report: AuditReport | null;
  error: string | null;
  thumbnail?: string;
}

/** 同时发起的审图请求数：9 张图分批并行，兼顾速度与大模型接口限流 */
const AUDIT_CONCURRENCY = 3;
const STORAGE_THEME_MODE_KEY = 'mech_audit_theme_mode_v1';

function loadStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_THEME_MODE_KEY);
    if (raw === 'system' || raw === 'dark' || raw === 'light') return raw;
  } catch {
    // Ignore storage access errors
  }
  return 'system';
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('audit');
  const [auditMode, setAuditMode] = useState<AuditMode>('standard');
  const [themeMode, setThemeMode] = useState<ThemeMode>(loadStoredThemeMode);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [adminToken, setAdminToken] = useState<string | null>(() => getStoredAdminToken());
  const [showLogin, setShowLogin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [drawings, setDrawings] = useState<DrawingItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [renderedPage, setRenderedPage] = useState<RenderedPdfPage | null>(null);
  const [isRenderingPdf, setIsRenderingPdf] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [auditingIds, setAuditingIds] = useState<Record<string, boolean>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [runProgress, setRunProgress] = useState<{ done: number; total: number } | null>(null);
  const [activeCheckId, setActiveCheckId] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfBytesCacheRef = useRef<Map<string, Uint8Array>>(new Map());
  const renderedImageCacheRef = useRef<Map<string, RenderedPdfPage>>(new Map());
  const auditModeRef = useRef<AuditMode>(auditMode);
  const drawingsRef = useRef<DrawingItem[]>(drawings);
  auditModeRef.current = auditMode;
  drawingsRef.current = drawings;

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

  // 启动时校验已保存的管理员令牌（服务重启或过期后自动退出管理员状态）
  useEffect(() => {
    const stored = getStoredAdminToken();
    if (!stored) return;
    let cancelled = false;
    void checkAdminSession(stored).then((ok) => {
      if (cancelled || ok) return;
      clearAdminToken();
      setAdminToken(null);
      setActiveView('audit');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAdminLoggedIn = (token: string) => {
    storeAdminToken(token);
    setAdminToken(token);
    setShowLogin(false);
    setActiveView('admin');
  };

  const handleAdminLogout = useCallback(() => {
    clearAdminToken();
    setAdminToken(null);
    setActiveView('audit');
  }, []);

  const handleAdminUnauthorized = useCallback(() => {
    clearAdminToken();
    setAdminToken(null);
    setActiveView('audit');
    setNotice('管理员登录已过期，请重新登录。');
  }, []);

  // 规则保存在服务端：修改规则、审核等级、零件类型后，让服务端用最新规则重算已审核的图纸
  const reEvaluateDrawings = useCallback(
    async (overrides?: { auditMode?: AuditMode; onlyId?: string; requestedCategory?: PartCategory }) => {
      const targets = drawingsRef.current.filter(
        (d) => d.report && (!overrides?.onlyId || d.id === overrides.onlyId),
      );
      await Promise.all(
        targets.map(async (d) => {
          try {
            const updated = await reEvaluateOnServer<AuditReport>({
              fileName: d.fileName,
              requestedCategory: overrides?.requestedCategory ?? d.requestedCategory,
              auditMode: overrides?.auditMode ?? auditModeRef.current,
              extraction: d.report!.extraction,
              preserveManualChecks: d.report!.checks,
            });
            // 重算期间如果用户又改了该图的批注，则放弃这次结果，避免覆盖人工修改
            setDrawings((prev) =>
              prev.map((x) => (x.id === d.id && x.report === d.report ? { ...x, report: updated } : x)),
            );
          } catch (err: any) {
            setNotice(`重算「${d.fileName}」失败：${err?.message || '未知错误'}`);
          }
        }),
      );
    },
    [],
  );

  const handleAuditModeChange = useCallback(
    (nextMode: AuditMode) => {
      setAuditMode(nextMode);
      void reEvaluateDrawings({ auditMode: nextMode });
    },
    [reEvaluateDrawings],
  );

  const handleRulesSaved = useCallback(() => {
    void reEvaluateDrawings();
  }, [reEvaluateDrawings]);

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

  // Run automated audit on a specific drawing（规则由服务端提供，请求里不再携带规则）
  const auditSingleDrawing = useCallback(
    async (item: DrawingItem) => {
      setAuditingIds((prev) => ({ ...prev, [item.id]: true }));
      setDrawings((prev) => prev.map((d) => (d.id === item.id ? { ...d, error: null } : d)));
      try {
        const bytes = await ensurePdfBytes(item);
        const pdfBase64 = uint8ArrayToBase64(bytes);

        let payload: any = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await fetch('/api/audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fileName: item.fileName,
              pdfBase64,
              partCategory: item.requestedCategory,
              auditMode: auditModeRef.current,
            }),
          });
          payload = await response.json();
          if (response.ok) break;
          // 大模型接口限流/繁忙：等几秒自动重试一次
          if ((response.status === 429 || response.status === 503) && attempt === 0) {
            await sleep(4000);
            continue;
          }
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
        setDrawings((prev) => prev.map((d) => (d.id === item.id ? { ...d, error: message } : d)));
      } finally {
        setAuditingIds((prev) => ({ ...prev, [item.id]: false }));
      }
    },
    [ensurePdfBytes],
  );

  const handleRunCurrentAudit = () => {
    if (selectedDrawing) {
      void auditSingleDrawing(selectedDrawing);
    }
  };

  // 对勾选的图纸（最多 9 张）分批并行审核
  const handleStartAudit = async () => {
    if (isRunning) return;
    const targets = drawingsRef.current.filter((d) => checkedIds.includes(d.id));
    if (targets.length === 0) return;
    setIsRunning(true);
    setRunProgress({ done: 0, total: targets.length });
    try {
      let next = 0;
      let done = 0;
      const worker = async () => {
        while (next < targets.length) {
          const item = targets[next++];
          await auditSingleDrawing(item);
          done += 1;
          setRunProgress({ done, total: targets.length });
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(AUDIT_CONCURRENCY, targets.length) }, () => worker()),
      );
    } finally {
      setIsRunning(false);
      setRunProgress(null);
    }
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (fileArray.length === 0) return;

    const room = MAX_QUEUE - drawingsRef.current.length;
    if (room <= 0) {
      setNotice(`队列已满（最多 ${MAX_QUEUE} 张），请先移除或清空部分图纸。`);
      return;
    }
    const accepted = fileArray.slice(0, room);
    if (fileArray.length > accepted.length) {
      setNotice(`队列最多 ${MAX_QUEUE} 张，已忽略多出的 ${fileArray.length - accepted.length} 张图纸。`);
    }

    const newItems: DrawingItem[] = [];
    for (const file of accepted) {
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

    setDrawings((prev) => [...prev, ...newItems].slice(0, MAX_QUEUE));
    setCheckedIds((prev) => [...prev, ...newItems.map((n) => n.id)]);
    setSelectedId(newItems[0].id);
    setActiveView('audit');

    // 缩略图逐张异步生成，不阻塞审核
    for (const item of newItems) {
      void renderPdfThumbnail(item.pdfBytes)
        .then((thumbnail) => {
          setDrawings((prev) => prev.map((d) => (d.id === item.id ? { ...d, thumbnail } : d)));
        })
        .catch(() => {
          // 缩略图失败不影响审核
        });
    }
  };

  const handleCategoryChange = (cat: PartCategory) => {
    if (!selectedDrawing) return;
    const id = selectedDrawing.id;
    setDrawings((prev) => prev.map((d) => (d.id === id ? { ...d, requestedCategory: cat } : d)));
    void reEvaluateDrawings({ onlyId: id, requestedCategory: cat });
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

  const handleRemoveDrawing = (id: string) => {
    clearCachesForIds([id]);
    setCheckedIds((prev) => prev.filter((x) => x !== id));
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
    setCheckedIds([]);
    setSelectedId('');
    setRenderedPage(null);
    setActiveCheckId(null);
  };

  const handleToggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleToggleAll = () => {
    setCheckedIds((prev) => (prev.length === drawings.length ? [] : drawings.map((d) => d.id)));
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files?.length) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const railItemClass = (active: boolean) =>
    `flex flex-col items-center gap-1.5 w-[76px] text-xs leading-4 font-semibold cursor-pointer ${
      active ? 'text-white' : 'text-[#9AA7C2] hover:text-white'
    }`;
  const railTileClass = (active: boolean, tint?: string) =>
    `w-[52px] h-[52px] rounded-[18px] flex items-center justify-center transition-colors ${
      active ? 'bg-[#2D5BFF] text-white' : tint ?? 'bg-white/10 hover:bg-white/20'
    }`;

  return (
    <div className="h-screen flex flex-col-reverse md:flex-row bg-[#E9EDF6] dark:bg-[#0D111A] text-[#0B1220] dark:text-slate-100 overflow-hidden transition-colors duration-200">
      {/* Single Global Hidden PDF File Input */}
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

      {/* 左侧功能导航：每个入口 = 大图标 + 名称，全局不重复 */}
      <nav
        aria-label="主导航"
        className="relative shrink-0 md:w-[92px] flex flex-row md:flex-col items-center justify-around md:justify-start gap-1 md:gap-3.5 px-2 py-2 md:px-0 md:py-[18px] bg-[#0B1220] text-white"
      >
        <span className="hidden md:flex w-[52px] h-[52px] rounded-[18px] bg-[#FFD21F] text-[#0B1220] items-center justify-center mb-2.5">
          <ClipboardCheck className="w-[30px] h-[30px]" />
        </span>

        <button
          type="button"
          onClick={() => setActiveView('audit')}
          aria-current={activeView === 'audit' ? 'page' : undefined}
          className={railItemClass(activeView === 'audit')}
        >
          <span className={railTileClass(activeView === 'audit')}>
            <ClipboardCheck className="w-7 h-7" />
          </span>
          审图
        </button>

        <span className="hidden md:block flex-1" />

        {adminToken && (
          <button
            type="button"
            onClick={() => setActiveView('admin')}
            aria-current={activeView === 'admin' ? 'page' : undefined}
            className={railItemClass(activeView === 'admin')}
          >
            <span className={railTileClass(activeView === 'admin')}>
              <ShieldCheck className="w-7 h-7" />
            </span>
            管理后台
          </button>
        )}

        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          aria-expanded={settingsOpen}
          className={railItemClass(settingsOpen)}
        >
          <span className={railTileClass(false)}>
            <Settings className="w-7 h-7" />
          </span>
          设置
        </button>

        <button
          type="button"
          onClick={() => (adminToken ? handleAdminLogout() : setShowLogin(true))}
          title={adminToken ? '当前为管理员，点击退出' : '点击登录管理员'}
          aria-label={adminToken ? '当前身份：管理员，点击退出' : '当前身份：审图员，点击登录管理员'}
          className={railItemClass(false)}
        >
          <span className={railTileClass(false, adminToken ? 'bg-[#00BFA6] text-[#0B1220]' : 'bg-[#3A4663] text-white')}>
            <User className="w-7 h-7" />
          </span>
          {adminToken ? '管理员' : '审图员'}
        </button>

        {settingsOpen && (
          <div
            role="dialog"
            aria-label="设置"
            className="absolute z-40 md:left-[100px] md:bottom-[96px] bottom-[76px] right-2 w-[264px] rounded-3xl bg-white dark:bg-[#171C28] text-[#0B1220] dark:text-slate-100 p-4 shadow-2xl border border-[#DCE1EC] dark:border-[#2E3444]"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">设置</span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="关闭设置"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div role="group" aria-label="显示模式" className="mt-3 flex gap-1 p-1 rounded-2xl bg-[#EEF1F8] dark:bg-[#232A3B]">
              {(
                [
                  { id: 'system', label: '跟随系统', Icon: Monitor },
                  { id: 'dark', label: '深色', Icon: Moon },
                  { id: 'light', label: '浅色', Icon: Sun },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={themeMode === id}
                  onClick={() => setThemeMode(id)}
                  className={`flex-1 flex flex-col items-center gap-1 py-2 rounded-xl text-[11px] font-semibold cursor-pointer ${
                    themeMode === id
                      ? 'bg-[#0B1220] dark:bg-[#FFD21F] text-white dark:text-[#0B1220]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-3 flex justify-start">
              <PWAInstallButton />
            </div>
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">版本 V{APP_VERSION}</p>
          </div>
        )}
      </nav>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {notice && (
          <div
            role="status"
            className="shrink-0 mx-3 mt-3 flex items-center gap-3 rounded-2xl bg-[#FFF4CC] dark:bg-[#3A3210] text-[#5C4700] dark:text-[#F5DC7A] px-4 py-2.5 text-sm"
          >
            <span className="flex-1 min-w-0">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="关闭提示"
              className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeView === 'admin' && adminToken ? (
          <main className="flex-1 min-h-0 overflow-y-auto">
            <AdminView
              token={adminToken}
              onLogout={handleAdminLogout}
              onUnauthorized={handleAdminUnauthorized}
              onRulesSaved={handleRulesSaved}
            />
          </main>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-3">
            {/* 横向队列：最多 9 格，高度固定，不占用审图区域 */}
            <DrawingQueueTray
              items={drawings}
              selectedId={selectedId}
              checkedIds={checkedIds}
              auditingIds={auditingIds}
              isRunning={isRunning}
              runProgress={runProgress}
              isDragOver={isDragOver}
              onSelect={setSelectedId}
              onToggleCheck={handleToggleCheck}
              onToggleAll={handleToggleAll}
              onRemove={handleRemoveDrawing}
              onClearAll={handleClearAllDrawings}
              onUpload={() => fileInputRef.current?.click()}
              onStart={() => void handleStartAudit()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
            />

            <main className="flex-1 min-h-[520px] flex flex-col">
              {/* 深色图纸舞台：底部留出 28px，让结论面板像底部抽屉一样叠在上面 */}
              <div className="flex-1 min-h-0 rounded-[28px] overflow-hidden bg-[#141E33] pb-7">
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
      </div>

      {showLogin && <AdminLoginDialog onClose={() => setShowLogin(false)} onLoggedIn={handleAdminLoggedIn} />}
      <OfflineIndicator />
    </div>
  );
}
