import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AUDIT_MODE_LABELS,
  AuditHighlight,
  AuditMode,
  AuditReport,
  AuditStatus,
  BoundingBox2D,
  DEFECT_CATEGORY_OPTIONS,
  DefectCategory,
  PART_CATEGORY_LABELS,
  PartCategory,
} from '../shared/auditTypes';
import { RenderedPdfPage, SIGN_OFF_LABELS } from '../utils/pdfUtils';
import {
  IconBatchNine,
  IconBoxAnnotate,
  IconGridNineView,
  IconManualClipboard,
  IconPartAuto,
  IconPartCnc,
  IconPartLathe,
  IconPartSheet,
  IconReviewBlueprint,
  IconSingleAudit,
  IconUploadPdf,
} from './EngineeringIcons';

type OverlayMode = 'defects' | 'all' | 'hidden';
export type CanvasViewMode = 'single' | 'grid9';

export interface NewManualAnnotationPayload {
  box: BoundingBox2D;
  status: AuditStatus;
  defectCategory: DefectCategory;
  note: string;
}

export interface GridDrawingSummary {
  id: string;
  fileName: string;
  requestedCategory: PartCategory;
  report: AuditReport | null;
  error: string | null;
  thumbnailUrl?: string;
  isAuditing: boolean;
  progressMessage?: string;
  isBatchChecked: boolean;
}

interface CadPdfViewerProps {
  fileName: string | null;
  renderedPage: RenderedPdfPage | null;
  isRenderingPdf: boolean;
  renderError: string | null;
  partCategory: PartCategory;
  onPartCategoryChange: (cat: PartCategory) => void;
  auditMode: AuditMode;
  onAuditModeChange: (mode: AuditMode) => void;
  isAuditing: boolean;
  onRunAudit: () => void;
  onStartManualReview: () => void;
  report: AuditReport | null;
  activeCheckId: string | null;
  onSelectCheckId: (id: string | null) => void;
  onAddManualAnnotation: (payload: NewManualAnnotationPayload) => void;
  onDropFiles?: (files: FileList) => void;
  onPageChange: (page: number) => void;
  isQueueOpen?: boolean;
  onToggleQueue?: () => void;
  queueCount?: number;
  isInspectorOpen?: boolean;
  onToggleInspector?: () => void;
  // Multi-drawing (up to 9) batch & grid controls
  viewMode: CanvasViewMode;
  onViewModeChange: (mode: CanvasViewMode) => void;
  gridItems: GridDrawingSummary[];
  selectedDrawingId: string;
  onSelectGridDrawing: (id: string) => void;
  onToggleBatchCheck: (id: string) => void;
  batchTargetCount: number;
  isBatchAuditing: boolean;
  onBatchAudit: () => void;
}

const HIGHLIGHT_STYLES: Record<
  AuditStatus,
  { border: string; bg: string; labelBg: string; focusRing: string; prefix: string }
> = {
  fail: {
    border: 'border-red-600',
    bg: 'bg-red-600/12',
    labelBg: 'bg-red-600 text-white',
    focusRing: 'ring-2 ring-red-500/70',
    prefix: '!',
  },
  warning: {
    border: 'border-amber-500',
    bg: 'bg-amber-500/14',
    labelBg: 'bg-amber-600 text-white',
    focusRing: 'ring-2 ring-amber-500/70',
    prefix: '△',
  },
  pass: {
    border: 'border-emerald-600',
    bg: 'bg-emerald-500/10',
    labelBg: 'bg-emerald-700 text-white',
    focusRing: 'ring-2 ring-emerald-600/60',
    prefix: '✓',
  },
  na: {
    border: 'border-slate-500',
    bg: 'bg-slate-500/10',
    labelBg: 'bg-slate-700 text-white',
    focusRing: 'ring-2 ring-slate-500/40',
    prefix: '-',
  },
};

const PART_TYPE_OPTIONS: Array<{
  id: PartCategory;
  shortLabel: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'auto', shortLabel: '自动', Icon: IconPartAuto },
  { id: 'lathe', shortLabel: '车床', Icon: IconPartLathe },
  { id: 'cnc', shortLabel: 'CNC', Icon: IconPartCnc },
  { id: 'sheet_metal', shortLabel: '钣金', Icon: IconPartSheet },
];

export const CadPdfViewer: React.FC<CadPdfViewerProps> = ({
  fileName,
  renderedPage,
  isRenderingPdf,
  renderError,
  partCategory,
  onPartCategoryChange,
  auditMode,
  onAuditModeChange,
  isAuditing,
  onRunAudit,
  onStartManualReview,
  report,
  activeCheckId,
  onSelectCheckId,
  onAddManualAnnotation,
  onDropFiles,
  onPageChange,
  isQueueOpen = true,
  onToggleQueue,
  queueCount = 0,
  isInspectorOpen = true,
  onToggleInspector,
  viewMode,
  onViewModeChange,
  gridItems,
  selectedDrawingId,
  onSelectGridDrawing,
  onToggleBatchCheck,
  batchTargetCount,
  isBatchAuditing,
  onBatchAudit,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('defects');

  const [isDrawMode, setIsDrawMode] = useState(false);
  const [drawingBox, setDrawingBox] = useState<BoundingBox2D | null>(null);
  const [pendingBox, setPendingBox] = useState<BoundingBox2D | null>(null);
  const [manualStatus, setManualStatus] = useState<AuditStatus>('fail');
  const [manualCategory, setManualCategory] = useState<DefectCategory>('漏标');
  const [manualNote, setManualNote] = useState('');

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const drawOriginRef = useRef<{ xNorm: number; yNorm: number } | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 1080, h: 720 });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      setViewportSize({
        w: Math.max(320, Math.floor(el.clientWidth - 20)),
        h: Math.max(240, Math.floor(el.clientHeight - 24)),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPendingBox(null);
    setDrawingBox(null);
  }, [fileName, renderedPage?.pageNumber]);

  useEffect(() => {
    if (report) {
      setOverlayMode(report.failCount > 0 || report.warningCount > 0 ? 'defects' : 'all');
    }
  }, [report?.id]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
      if ((e.key === 'm' || e.key === 'M') && renderedPage && !isRenderingPdf && viewMode === 'single') {
        e.preventDefault();
        setIsDrawMode((v) => !v);
        setPendingBox(null);
        setDrawingBox(null);
      } else if (e.key === 'Escape' && (isDrawMode || pendingBox)) {
        setIsDrawMode(false);
        setPendingBox(null);
        setDrawingBox(null);
      } else if (e.key === '0' && renderedPage && viewMode === 'single') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [renderedPage, isRenderingPdf, isDrawMode, pendingBox, viewMode]);

  const handleZoomIn = () => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setZoom((z) => Math.min(3.5, Math.max(0.5, Number((z + delta).toFixed(2)))));
    }
  };

  const clientPointToNormalized = (clientX: number, clientY: number) => {
    const rect = sheetRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const xNorm = Math.max(0, Math.min(1000, Math.round(((clientX - rect.left) / rect.width) * 1000)));
    const yNorm = Math.max(0, Math.min(1000, Math.round(((clientY - rect.top) / rect.height) * 1000)));
    return { xNorm, yNorm };
  };

  const handleViewportMouseDown: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (e.button !== 0 || isDrawMode || viewMode !== 'single') return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleViewportMouseMove: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (isDrawMode && drawOriginRef.current) {
      const pt = clientPointToNormalized(e.clientX, e.clientY);
      if (!pt) return;
      const { xNorm: sx, yNorm: sy } = drawOriginRef.current;
      setDrawingBox([
        Math.min(sy, pt.yNorm),
        Math.min(sx, pt.xNorm),
        Math.max(sy, pt.yNorm),
        Math.max(sx, pt.xNorm),
      ]);
      return;
    }

    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handleViewportMouseUp = () => {
    if (isDrawMode && drawOriginRef.current) {
      drawOriginRef.current = null;
      if (drawingBox) {
        const [y1, x1, y2, x2] = drawingBox;
        if (y2 - y1 >= 12 && x2 - x1 >= 12) {
          setPendingBox(drawingBox);
          setManualStatus('fail');
          setManualCategory('漏标');
          setManualNote('');
        }
      }
      setDrawingBox(null);
      return;
    }

    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleSheetMouseDown: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (!isDrawMode || e.button !== 0) return;
    e.stopPropagation();
    const pt = clientPointToNormalized(e.clientX, e.clientY);
    if (!pt) return;
    setPendingBox(null);
    drawOriginRef.current = pt;
    setDrawingBox([pt.yNorm, pt.xNorm, pt.yNorm, pt.xNorm]);
  };

  const handleConfirmManualAnnotation = () => {
    if (!pendingBox) return;
    const trimmed = manualNote.trim();
    const defaultNote =
      manualStatus === 'pass' ? '人工复核通过（绿区）' : `${manualCategory}（人工圈选标注）`;

    onAddManualAnnotation({
      box: pendingBox,
      status: manualStatus,
      defectCategory: manualStatus === 'pass' ? '人工批注' : manualCategory,
      note: trimmed || defaultNote,
    });
    setPendingBox(null);
    setManualNote('');
    if (overlayMode === 'hidden') setOverlayMode('all');
    if (manualStatus === 'pass' && overlayMode === 'defects') setOverlayMode('all');
  };

  const visibleHighlights: Array<AuditHighlight & { checkId: string; ruleCode: string }> = [];
  if (report && overlayMode !== 'hidden') {
    const checksToShow = (
      activeCheckId
        ? report.checks.filter((c) => c.id === activeCheckId)
        : report.checks
    ).filter((c) => c.reviewDisposition !== 'false_positive');

    for (const c of checksToShow) {
      for (const h of c.highlights) {
        if (
          !activeCheckId &&
          overlayMode === 'defects' &&
          h.status !== 'fail' &&
          h.status !== 'warning' &&
          !h.isManual
        ) {
          continue;
        }
        visibleHighlights.push({ ...h, checkId: c.id, ruleCode: c.ruleCode });
      }
    }
  }

  visibleHighlights.sort((a, b) => {
    const rank = { na: 0, pass: 1, warning: 2, fail: 3 };
    return rank[a.status] - rank[b.status];
  });

  const defectHighlightCount = report
    ? report.checks
        .filter((c) => c.reviewDisposition !== 'false_positive')
        .reduce(
          (acc, c) =>
            acc + c.highlights.filter((h) => h.status === 'fail' || h.status === 'warning').length,
          0,
        )
    : 0;

  return (
    <div className="flex flex-col h-full min-w-0 bg-white dark:bg-[#151923]">
      {/* Zero-Overlap iOS Continuous-Corner Single-Row Action Bar */}
      <div className="h-[50px] px-3 border-b border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#151923] shrink-0 flex items-center justify-between gap-3 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {!isQueueOpen && onToggleQueue && (
            <button
              type="button"
              onClick={onToggleQueue}
              title="展开图纸队列"
              className="ios-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-black/[0.08] dark:border-white/[0.1] bg-[#F4F5F7] dark:bg-[#1C2230] text-[12px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-[#EAECEF] shrink-0 cursor-pointer"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-[#FF6900]" />
              <span className="font-mono tabular-nums">{queueCount}</span>
            </button>
          )}

          {/* Single / 9-Grid View Switcher */}
          <div className="ios-group inline-flex items-center bg-[#F4F5F7] dark:bg-[#1C2230] shrink-0">
            <button
              type="button"
              onClick={() => onViewModeChange('single')}
              title="单图大画布精审模式"
              className={`ios-segment flat-btn inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                viewMode === 'single'
                  ? 'bg-white dark:bg-[#252D3E] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <IconReviewBlueprint className="w-3.5 h-3.5 shrink-0" />
              <span>单图</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('grid9')}
              title="九宫格多图看板（同屏最多 9 张并发审图）"
              className={`ios-segment flat-btn inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                viewMode === 'grid9'
                  ? 'bg-white dark:bg-[#252D3E] text-[#FF6900] shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <IconGridNineView className="w-3.5 h-3.5 shrink-0" />
              <span>九宫格</span>
            </button>
          </div>

          {/* Part Type Selector */}
          <div className="ios-group inline-flex items-center bg-[#F4F5F7] dark:bg-[#1C2230] shrink-0">
            {PART_TYPE_OPTIONS.map(({ id, shortLabel, Icon }) => {
              const active = partCategory === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onPartCategoryChange(id)}
                  title={`零件类型：${PART_CATEGORY_LABELS[id]}`}
                  className={`ios-segment flat-btn inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#252D3E] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Audit Mode Toggle (Restrained Neutral + Obsidian/Orange Harmony) */}
          <div className="ios-group inline-flex items-center bg-[#F4F5F7] dark:bg-[#1C2230] shrink-0">
            {(['standard', 'strict'] as AuditMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onAuditModeChange(mode)}
                className={`ios-segment flat-btn px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap cursor-pointer ${
                  auditMode === mode
                    ? mode === 'strict'
                      ? 'bg-[#14171F] dark:bg-[#FF6900] text-white'
                      : 'bg-white dark:bg-[#252D3E] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {AUDIT_MODE_LABELS[mode]}
              </button>
            ))}
          </div>
        </div>

        {/* Right Primary Actions (Zero Duplicate Buttons · Zero Overlay Collision) */}
        <div className="flex items-center gap-2 shrink-0">
          {viewMode === 'single' && (
            <button
              type="button"
              disabled={!renderedPage || isRenderingPdf}
              onClick={() => {
                setIsDrawMode((v) => !v);
                setPendingBox(null);
                setDrawingBox(null);
              }}
              className={`ios-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-semibold border whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                isDrawMode
                  ? 'border-[#FF6900] bg-[#FF6900] text-white'
                  : 'border-black/[0.08] dark:border-white/[0.1] bg-[#F4F5F7] dark:bg-[#1C2230] text-slate-800 dark:text-slate-100 hover:bg-[#EAECEF]'
              }`}
              title="在图面拖拽框选添加人工批注（快捷键 M）"
            >
              <IconBoxAnnotate className="w-4 h-4 shrink-0" />
              <span>{isDrawMode ? '退出圈选' : '圈选'}</span>
            </button>
          )}

          {viewMode === 'single' && renderedPage && !report && (
            <button
              type="button"
              onClick={onStartManualReview}
              className="ios-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-semibold border border-black/[0.08] dark:border-white/[0.1] bg-[#F4F5F7] dark:bg-[#1C2230] text-slate-800 dark:text-slate-100 hover:bg-[#EAECEF] whitespace-nowrap cursor-pointer"
              title="不调 AI，直接打开手动审核清单"
            >
              <IconManualClipboard className="w-4 h-4 shrink-0" />
              <span>手审</span>
            </button>
          )}

          {viewMode === 'single' && (
            <button
              type="button"
              disabled={!renderedPage || isAuditing || isRenderingPdf}
              onClick={onRunAudit}
              className="ios-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-white bg-[#14171F] hover:bg-[#232836] dark:bg-white dark:text-[#14171F] dark:hover:bg-slate-200 disabled:bg-slate-200 dark:disabled:bg-[#1C2230] disabled:text-slate-400 whitespace-nowrap cursor-pointer"
              title="审核当前图纸（快捷键 Ctrl+Enter）"
            >
              {isAuditing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <IconSingleAudit className="w-4 h-4 shrink-0" />
              )}
              <span>{isAuditing ? '审核中' : report ? '重审当前' : '审当前图'}</span>
            </button>
          )}

          {/* Sole Batch Audit CTA (Up to 9 Drawings · Unique Brand Orange Accent) */}
          <button
            type="button"
            disabled={isBatchAuditing || batchTargetCount === 0}
            onClick={onBatchAudit}
            className="ios-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-[#FF6900] hover:bg-[#E85D00] disabled:bg-slate-200 dark:disabled:bg-[#1C2230] disabled:text-slate-400 whitespace-nowrap cursor-pointer"
            title="一次最多并发审核 9 张图纸"
          >
            {isBatchAuditing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <IconBatchNine className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isBatchAuditing ? '批审中...' : `批审 (${Math.min(9, batchTargetCount)}/9)`}
            </span>
          </button>

          {onToggleInspector && (
            <button
              type="button"
              onClick={onToggleInspector}
              title={isInspectorOpen ? '收起右侧审图结果（更大画布）' : '展开右侧审图结果'}
              className={`ios-btn p-1.5 border cursor-pointer ${
                isInspectorOpen
                  ? 'border-black/[0.08] dark:border-white/[0.1] bg-[#F4F5F7] dark:bg-[#1C2230] text-slate-700 dark:text-slate-200 hover:bg-[#EAECEF]'
                  : 'border-[#FF6900]/35 bg-[#FFF2E8] dark:bg-[#FF6900]/15 text-[#FF6900]'
              }`}
            >
              {isInspectorOpen ? (
                <PanelRightClose className="w-4 h-4" />
              ) : (
                <PanelRightOpen className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Viewport: Premium Contrast Background (NO GRID LINES) */}
      <div
        ref={viewportRef}
        className={`relative flex-1 min-h-0 overflow-hidden stage-contrast-bg ${
          viewMode === 'grid9'
            ? 'overflow-y-auto p-4'
            : `flex items-center justify-center select-none ${
                isDrawMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`
        }`}
        onWheel={viewMode === 'single' ? handleWheel : undefined}
        onMouseDown={viewMode === 'single' ? handleViewportMouseDown : undefined}
        onMouseMove={viewMode === 'single' ? handleViewportMouseMove : undefined}
        onMouseUp={viewMode === 'single' ? handleViewportMouseUp : undefined}
        onMouseLeave={viewMode === 'single' ? handleViewportMouseUp : undefined}
        onDragOver={(e) => {
          if (onDropFiles) e.preventDefault();
        }}
        onDrop={(e) => {
          if (onDropFiles && e.dataTransfer.files?.length) {
            e.preventDefault();
            onDropFiles(e.dataTransfer.files);
          }
        }}
      >
        {/* === VIEW MODE A: 9-DRAWING MULTI-CARD GRID (Zero Duplicate Upload Button) === */}
        {viewMode === 'grid9' && (
          <div className="max-w-[1440px] mx-auto space-y-3">
            <div className="ios-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white/95 dark:bg-[#151923]/95">
              <div className="flex items-center gap-2.5">
                <IconBatchNine className="w-5 h-5 shrink-0" />
                <div>
                  <h2 className="typo-h3 text-slate-900 dark:text-slate-100">
                    多图并发审图看板（单批最多 9 张）
                  </h2>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    勾选图纸后点击右上角「批审」一键并行审核；点击任意卡片即刻切换单图大图精审。
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#FFF2E8] dark:bg-[#FF6900]/18 text-[#FF6900] text-[12px] font-mono font-semibold tabular-nums">
                已选 {Math.min(9, batchTargetCount)} / 9 张
              </span>
            </div>

            {gridItems.length === 0 ? (
              <div className="ios-card py-20 text-center bg-white/95 dark:bg-[#151923]/95">
                <IconUploadPdf className="w-12 h-12 mx-auto mb-3" />
                <h3 className="typo-h2 text-slate-900 dark:text-slate-100">拖入最多 9 张工程图 PDF</h3>
                <p className="mt-1 typo-caption text-slate-500 dark:text-slate-400">
                  从左侧队列底部导入或直接拖入画布，自动生成九宫格并支持并发审图
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {gridItems.slice(0, 9).map((item, index) => {
                  const isCurrent = item.id === selectedDrawingId;
                  const statusBadge = item.isAuditing ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF2E8] dark:bg-[#FF6900]/20 text-[#FF6900] text-[11px] font-semibold">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      审核中
                    </span>
                  ) : item.error ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 text-[11px] font-semibold">
                      <XCircle className="w-3 h-3" />
                      异常
                    </span>
                  ) : !item.report ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-[#1C2230] text-slate-500 dark:text-slate-400 text-[11px] font-medium">
                      待审核
                    </span>
                  ) : item.report.manualSignOff?.decision === 'approved' ||
                    item.report.overallStatus === 'pass' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      {item.report.manualSignOff?.decision === 'approved'
                        ? SIGN_OFF_LABELS[item.report.manualSignOff.decision].replace('人工复核·', '')
                        : '绿区通过'}
                    </span>
                  ) : item.report.overallStatus === 'fail' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 text-[11px] font-semibold font-mono tabular-nums">
                      <XCircle className="w-3 h-3" />
                      {item.report.failCount}项红区
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 text-[11px] font-semibold font-mono tabular-nums">
                      <AlertTriangle className="w-3 h-3" />
                      {item.report.warningCount}项复核
                    </span>
                  );

                  return (
                    <div
                      key={item.id}
                      onClick={() => onSelectGridDrawing(item.id)}
                      className={`ios-card group bg-white dark:bg-[#151923] overflow-hidden cursor-pointer transition-all flex flex-col ${
                        isCurrent
                          ? 'ring-2 ring-[#FF6900]/55 border-[#FF6900]'
                          : 'hover:border-black/[0.18] dark:hover:border-white/[0.2]'
                      }`}
                    >
                      <div className="relative h-44 bg-[#F7F8FA] dark:bg-[#0D1017] flex items-center justify-center p-2 border-b border-black/[0.06] dark:border-white/[0.07] overflow-hidden">
                        <span className="absolute top-2.5 left-2.5 z-10 px-2 py-0.5 rounded-[8px] bg-[#14171F]/85 text-white text-[10px] font-mono font-bold">
                          #{index + 1}
                        </span>
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-[9px] bg-white/95 dark:bg-[#151923]/95 border border-black/[0.1] dark:border-white/[0.14] text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={item.isBatchChecked}
                            onChange={() => onToggleBatchCheck(item.id)}
                            className="rounded accent-[#FF6900]"
                          />
                          <span>批审</span>
                        </label>

                        {item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.fileName}
                            className="max-w-full max-h-full object-contain bg-white rounded-[8px] border border-black/[0.08]"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-slate-400">
                            <IconReviewBlueprint className="w-8 h-8 opacity-75" />
                            <span className="text-[11px]">点击加载大图预览</span>
                          </div>
                        )}

                        {item.isAuditing && (
                          <div className="absolute inset-0 bg-[#14171F]/55 flex flex-col items-center justify-center gap-1.5 px-3 text-center">
                            <Loader2 className="w-5 h-5 animate-spin text-[#FF6900]" />
                            <span className="text-[11px] text-white font-medium line-clamp-2">
                              {item.progressMessage || '正在审图...'}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div
                            className="text-[12px] font-mono font-semibold text-slate-900 dark:text-slate-100 truncate"
                            title={item.fileName}
                          >
                            {item.fileName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {item.report
                              ? PART_CATEGORY_LABELS[item.report.resolvedCategory]
                              : PART_CATEGORY_LABELS[item.requestedCategory]}
                          </div>
                        </div>
                        <div className="shrink-0">{statusBadge}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {gridItems.length > 9 && (
              <p className="text-center text-[12px] text-slate-600 dark:text-slate-400">
                当前队列共有 {gridItems.length} 张图纸，九宫格展示前 9 张；其余图纸可在左侧队列切换查看或分批审核。
              </p>
            )}
          </div>
        )}

        {/* === VIEW MODE B: MAXIMIZED SINGLE-DRAWING CANVAS === */}
        {viewMode === 'single' && (
          <>
            {isDrawMode && renderedPage && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-1.5 bg-[#151821] text-white text-[12px] font-medium rounded-full border border-white/15 pointer-events-none flex items-center gap-2">
                <IconBoxAnnotate className="w-4 h-4" />
                <span>手动圈选模式：按住鼠标左键在图纸上拖出问题区域（Esc 退出）</span>
              </div>
            )}

            {isRenderingPdf && (
              <div className="flex items-center gap-2.5 text-slate-800 dark:text-slate-100 bg-white/95 dark:bg-[#141822]/95 px-5 py-3.5 rounded-2xl border border-[#E5E8F0] dark:border-[#252E42]">
                <Loader2 className="w-4 h-4 animate-spin text-[#FF6900]" />
                <span className="typo-body font-semibold">正在高清渲染工程图纸...</span>
              </div>
            )}

            {!isRenderingPdf && renderError && (
              <div className="max-w-md bg-white dark:bg-[#141822] border border-red-300 dark:border-red-800 rounded-2xl p-5 text-center">
                <p className="typo-h3 text-red-700 dark:text-red-400">PDF 图纸渲染失败</p>
                <p className="mt-1.5 typo-caption text-slate-600 dark:text-slate-300">{renderError}</p>
              </div>
            )}

            {/* Apple iOS Continuous-Corner Empty Stage Card */}
            {!isRenderingPdf && !renderError && !renderedPage && (
              <div className="ios-card max-w-md text-center px-8 py-9 bg-white/95 dark:bg-[#151923]/95">
                <div className="w-16 h-16 mx-auto mb-4 rounded-[18px] bg-[#FFF2E8] dark:bg-[#FF6900]/16 border border-[#FF6900]/20 flex items-center justify-center">
                  <IconUploadPdf className="w-10 h-10" />
                </div>
                <h2 className="typo-h2 text-slate-900 dark:text-slate-100">
                  拖入工程图 PDF，一键快捷审图
                </h2>
                <p className="mt-2 typo-caption text-slate-500 dark:text-slate-400 leading-relaxed">
                  支持一次批量导入并并发审核最多 <span className="font-mono font-bold text-[#FF6900]">9</span> 张 2D 矢量工程图，智能排查漏标与规范异常。
                </p>
                <div className="mt-5 flex items-center justify-center gap-2 text-[11.5px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F4F5F7] dark:bg-[#1C2230]">
                    <IconPartLathe className="w-3.5 h-3.5" /> 车床件
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F4F5F7] dark:bg-[#1C2230]">
                    <IconPartCnc className="w-3.5 h-3.5" /> CNC件
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F4F5F7] dark:bg-[#1C2230]">
                    <IconPartSheet className="w-3.5 h-3.5" /> 钣金件
                  </span>
                </div>
              </div>
            )}

            {!isRenderingPdf && !renderError && renderedPage && (
              <div
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
                className="relative transition-transform duration-75 ease-out p-2 max-w-full max-h-full flex items-center justify-center"
              >
                {/* Pure Crisp White Engineering Paper Floating on Contrast Stage */}
                <div
                  ref={sheetRef}
                  onMouseDown={handleSheetMouseDown}
                  className="relative bg-white border border-slate-300/90 dark:border-slate-700 rounded-md overflow-hidden"
                >
                  <img
                    src={renderedPage.imageDataUrl}
                    alt={fileName || '机械零件工程图纸'}
                    draggable={false}
                    className="block w-auto h-auto object-contain"
                    style={{
                      maxWidth: `${viewportSize.w}px`,
                      maxHeight: `${viewportSize.h}px`,
                    }}
                  />

                  {visibleHighlights.map((h, idx) => {
                    const [ymin, xmin, ymax, xmax] = h.box;
                    const style = HIGHLIGHT_STYLES[h.status];
                    const isFocused = activeCheckId === h.checkId;
                    const isDefect = h.status === 'fail' || h.status === 'warning';
                    const nearTop = ymin < 65;

                    return (
                      <button
                        key={`${h.checkId}-${h.id || idx}`}
                        type="button"
                        disabled={isDrawMode}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCheckId(isFocused ? null : h.checkId);
                        }}
                        style={{
                          top: `${ymin / 10}%`,
                          left: `${xmin / 10}%`,
                          height: `${(ymax - ymin) / 10}%`,
                          width: `${(xmax - xmin) / 10}%`,
                        }}
                        className={`absolute ${
                          isDefect ? 'border-[2px]' : 'border-[1.5px]'
                        } ${h.isEstimatedRegion ? 'border-dashed' : 'border-solid'} ${style.border} ${
                          style.bg
                        } transition-all ${isDrawMode ? 'pointer-events-none' : 'cursor-pointer'} ${
                          isFocused
                            ? `${style.focusRing} z-30 opacity-100`
                            : isDefect
                              ? 'z-20 opacity-95 hover:opacity-100'
                              : 'z-10 opacity-75 hover:opacity-100'
                        }`}
                        title={`${h.ruleCode}: ${h.label}`}
                      >
                        <span
                          className={`absolute ${
                            nearTop ? 'top-0.5' : '-top-5'
                          } left-0 px-1.5 py-0.5 text-[10px] leading-tight font-mono font-semibold whitespace-nowrap rounded-xs max-w-[260px] truncate ${
                            style.labelBg
                          }`}
                        >
                          {style.prefix} {h.ruleCode} {h.defectTag ? `[${h.defectTag}] ` : ''}
                          {h.label}
                        </span>
                      </button>
                    );
                  })}

                  {(drawingBox || pendingBox) &&
                    (() => {
                      const [ymin, xmin, ymax, xmax] = (drawingBox || pendingBox)!;
                      const previewStyle = HIGHLIGHT_STYLES[manualStatus];
                      return (
                        <div
                          style={{
                            top: `${ymin / 10}%`,
                            left: `${xmin / 10}%`,
                            height: `${(ymax - ymin) / 10}%`,
                            width: `${(xmax - xmin) / 10}%`,
                          }}
                          className={`absolute border-[2px] border-dashed ${previewStyle.border} ${previewStyle.bg} z-40 pointer-events-none`}
                        >
                          <span
                            className={`absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-xs whitespace-nowrap ${previewStyle.labelBg}`}
                          >
                            人工圈选区
                          </span>
                        </div>
                      );
                    })()}
                </div>
              </div>
            )}

            {/* Floating Manual Annotation Composer (iOS Squircle) */}
            {pendingBox && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="ios-card absolute bottom-16 left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-lg bg-white dark:bg-[#151923] p-4"
              >
                <div className="flex items-center justify-between pb-2.5 border-b border-[#E5E8F0] dark:border-[#252E42]">
                  <div className="flex items-center gap-1.5">
                    <IconBoxAnnotate className="w-4 h-4" />
                    <h4 className="typo-h4 text-slate-900 dark:text-slate-100">添加手动圈选批注</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingBox(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                    aria-label="取消圈选"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
                  <div className="inline-flex items-center gap-0.5 bg-[#F3F4F8] dark:bg-[#1B2130] p-0.5 rounded-xl border border-[#E5E8F0] dark:border-[#252E42]">
                    {(
                      [
                        { id: 'fail', label: '红区·异常' },
                        { id: 'warning', label: '需复核' },
                        { id: 'pass', label: '绿区·通过' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setManualStatus(st.id)}
                        className={`flat-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          manualStatus === st.id
                            ? st.id === 'fail'
                              ? 'bg-red-600 text-white'
                              : st.id === 'pass'
                                ? 'bg-emerald-700 text-white'
                                : 'bg-amber-600 text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {manualStatus !== 'pass' && (
                    <select
                      value={manualCategory}
                      onChange={(e) => setManualCategory(e.target.value as DefectCategory)}
                      className="px-2.5 py-1 border border-[#E5E8F0] dark:border-[#34415C] rounded-xl text-[12px] text-slate-900 dark:text-slate-100 bg-white dark:bg-[#0C0F16] focus:outline-none focus:border-[#FF6900]"
                    >
                      {DEFECT_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          分类：{cat}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmManualAnnotation();
                    }}
                    placeholder="输入批注说明（如：孔缺十字中心线 / 此处尺寸已核对通过）"
                    className="flex-1 px-3 py-1.5 text-[12px] border border-[#E5E8F0] dark:border-[#34415C] rounded-xl bg-white dark:bg-[#0C0F16] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#FF6900]"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmManualAnnotation}
                    className="flat-btn inline-flex items-center gap-1 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-[#FF6900] hover:bg-[#E85D00] rounded-xl whitespace-nowrap cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>保存</span>
                  </button>
                </div>
              </div>
            )}

            {/* Bottom-Left Floating File & Legend Pill */}
            {renderedPage && !isRenderingPdf && !pendingBox && (
              <div className="absolute bottom-3 left-3 px-3 py-1.5 bg-white/92 dark:bg-[#141822]/92 border border-white/80 dark:border-[#252E42] rounded-full text-[11px] text-slate-600 dark:text-slate-300 pointer-events-none flex items-center gap-2">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 max-w-[180px] truncate">
                  {fileName}
                </span>
                <span className="text-slate-300 dark:text-slate-600">|</span>
                <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                  红区
                </span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  复核
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  绿区
                </span>
              </div>
            )}

            {/* Bottom-Right Floating Overlay Layer Switch + Page Nav + Zoom Capsule (Never Occludes Header!) */}
            {renderedPage && !isRenderingPdf && !pendingBox && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute bottom-3 right-3 z-20 flex items-center gap-2"
              >
                {report && (
                  <div className="ios-group inline-flex items-center bg-white/95 dark:bg-[#151923]/95 backdrop-blur-sm shadow-sm">
                    {(
                      [
                        { id: 'defects', label: `红区(${defectHighlightCount})` },
                        { id: 'all', label: '全框' },
                        { id: 'hidden', label: '隐藏' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setOverlayMode(opt.id);
                          if (opt.id !== 'hidden') onSelectCheckId(null);
                        }}
                        className={`ios-segment flat-btn px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          overlayMode === opt.id
                            ? opt.id === 'defects' && defectHighlightCount > 0
                              ? 'bg-red-600 text-white'
                              : 'bg-[#14171F] dark:bg-white text-white dark:text-[#14171F]'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {renderedPage.pageCount > 1 && (
                  <div className="flex items-center border border-black/[0.08] dark:border-white/[0.1] bg-white/95 dark:bg-[#151923]/95 rounded-full px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 font-mono tabular-nums">
                    <button
                      type="button"
                      disabled={renderedPage.pageNumber <= 1}
                      onClick={() => onPageChange(renderedPage.pageNumber - 1)}
                      className="p-1 hover:bg-[#F4F5F7] dark:hover:bg-[#1C2230] rounded-full disabled:opacity-35 cursor-pointer"
                      aria-label="上一页"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-1.5">
                      {renderedPage.pageNumber}/{renderedPage.pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={renderedPage.pageNumber >= renderedPage.pageCount}
                      onClick={() => onPageChange(renderedPage.pageNumber + 1)}
                      className="p-1 hover:bg-[#F4F5F7] dark:hover:bg-[#1C2230] rounded-full disabled:opacity-35 cursor-pointer"
                      aria-label="下一页"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex items-center border border-black/[0.08] dark:border-white/[0.1] rounded-full bg-white/95 dark:bg-[#151923]/95 overflow-hidden px-1 shadow-sm">
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    title="缩小"
                    aria-label="缩小"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-1 text-[11px] font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100 select-none min-w-[40px] text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={handleZoomIn}
                    className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    title="放大"
                    aria-label="放大"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[#FF6900] border-l border-black/[0.08] dark:border-white/[0.1] cursor-pointer"
                    title="适配窗口（快捷键 0）"
                    aria-label="适配窗口"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {isAuditing && (
              <div className="absolute inset-0 bg-[#151821]/25 dark:bg-black/50 flex items-center justify-center z-30">
                <div className="bg-white dark:bg-[#141822] border border-[#E5E8F0] dark:border-[#34415C] rounded-2xl px-5 py-4 flex items-center gap-3">
                  <Loader2 className="w-5 h-5 animate-spin text-[#FF6900] shrink-0" />
                  <div>
                    <p className="typo-h3 text-slate-900 dark:text-slate-100">正在执行 AI 自动审图</p>
                    <p className="typo-caption text-slate-500 dark:text-slate-400 mt-0.5">
                      正在核验标题栏、材质表处/硬度、包络尺寸、板厚、销孔及中心线...
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
