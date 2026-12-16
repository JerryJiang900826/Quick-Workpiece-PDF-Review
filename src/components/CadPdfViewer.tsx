import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Maximize2,
  SquarePen,
  X,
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
import { RenderedPdfPage } from '../utils/pdfUtils';

type OverlayMode = 'defects' | 'all' | 'hidden';

export interface NewManualAnnotationPayload {
  box: BoundingBox2D;
  status: AuditStatus;
  defectCategory: DefectCategory;
  note: string;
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
  report: AuditReport | null;
  activeCheckId: string | null;
  onSelectCheckId: (id: string | null) => void;
  onAddManualAnnotation: (payload: NewManualAnnotationPayload) => void;
  onDropFiles?: (files: FileList) => void;
  onPageChange: (page: number) => void;
}

const HIGHLIGHT_STYLES: Record<
  AuditStatus,
  { border: string; bg: string; labelBg: string; focusRing: string; prefix: string }
> = {
  fail: {
    border: 'border-red-600',
    bg: 'bg-red-600/15',
    labelBg: 'bg-red-600 text-white',
    focusRing: 'ring-4 ring-red-500/40',
    prefix: '!',
  },
  warning: {
    border: 'border-amber-600',
    bg: 'bg-amber-500/15',
    labelBg: 'bg-amber-600 text-white',
    focusRing: 'ring-4 ring-amber-500/35',
    prefix: '△',
  },
  pass: {
    border: 'border-emerald-600',
    bg: 'bg-emerald-500/10',
    labelBg: 'bg-emerald-700 text-white',
    focusRing: 'ring-2 ring-emerald-600/40',
    prefix: '✓',
  },
  na: {
    border: 'border-slate-500',
    bg: 'bg-slate-500/10',
    labelBg: 'bg-slate-700 text-white',
    focusRing: 'ring-2 ring-slate-500/30',
    prefix: '-',
  },
};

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
  report,
  activeCheckId,
  onSelectCheckId,
  onAddManualAnnotation,
  onDropFiles,
  onPageChange,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('defects');

  // Manual box-drawing states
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
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 960, h: 600 });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      setViewportSize({
        w: Math.max(320, Math.floor(el.clientWidth - 160)),
        h: Math.max(220, Math.floor(el.clientHeight - 48)),
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const handleZoomIn = () => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setZoom((z) => Math.min(3, Math.max(0.5, Number((z + delta).toFixed(2)))));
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
    if (e.button !== 0 || isDrawMode) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleViewportMouseMove: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (isDrawMode && drawOriginRef.current) {
      const pt = clientPointToNormalized(e.clientX, e.clientY);
      if (!pt) return;
      const { xNorm: sx, yNorm: sy } = drawOriginRef.current;
      const ymin = Math.min(sy, pt.yNorm);
      const xmin = Math.min(sx, pt.xNorm);
      const ymax = Math.max(sy, pt.yNorm);
      const xmax = Math.max(sx, pt.xNorm);
      setDrawingBox([ymin, xmin, ymax, xmax]);
      return;
    }

    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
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
    const checksToShow = activeCheckId
      ? report.checks.filter((c) => c.id === activeCheckId)
      : report.checks;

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
    ? report.checks.reduce(
        (acc, c) =>
          acc + c.highlights.filter((h) => h.status === 'fail' || h.status === 'warning').length,
        0,
      )
    : 0;

  return (
    <div className="flex flex-col h-full min-w-0 bg-[#141E33] text-white">
      {/* V2.0.0 顶部状态条：文件名 + 零件类型 + 审核等级 + 图面显示 */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 px-4 pt-3.5 pb-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-11 h-11 rounded-[15px] bg-[#FFD21F]/15 text-[#FFD21F] flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <div className="text-base font-bold leading-[22px] text-white truncate max-w-[260px] font-mono" title={fileName ?? undefined}>
              {fileName || '未选择图纸'}
            </div>
            <div className="text-xs leading-4 text-[#9AA7C2]">
              {fileName ? (report ? '已审核' : '待审核') : '请在上方队列选择图纸'}
            </div>
          </div>
        </div>

        <div className="flex-1" />

        <div role="group" aria-label="零件类型" className="flex gap-1 p-1 rounded-2xl bg-white/10">
          {(['auto', 'lathe', 'cnc', 'sheet_metal'] as PartCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={partCategory === cat}
              onClick={() => onPartCategoryChange(cat)}
              className={`px-3 py-1.5 rounded-xl text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                partCategory === cat ? 'bg-[#2D5BFF] text-white' : 'text-[#B8C3DA] hover:bg-white/10 hover:text-white'
              }`}
            >
              {PART_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <div role="group" aria-label="审核等级" className="flex gap-1 p-1 rounded-2xl bg-white/10">
          {(['standard', 'strict'] as AuditMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={auditMode === mode}
              onClick={() => onAuditModeChange(mode)}
              className={`px-3 py-1.5 rounded-xl text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                auditMode === mode ? 'bg-[#7C5CFF] text-white' : 'text-[#B8C3DA] hover:bg-white/10 hover:text-white'
              }`}
            >
              {AUDIT_MODE_LABELS[mode]}
            </button>
          ))}
        </div>

        {renderedPage && renderedPage.pageCount > 1 && (
          <div className="flex items-center gap-1 rounded-2xl bg-white/10 px-1.5 py-1.5 text-[13px] text-white font-mono tabular-nums">
            <button
              type="button"
              disabled={renderedPage.pageNumber <= 1}
              onClick={() => onPageChange(renderedPage.pageNumber - 1)}
              className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              aria-label="上一页"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-1">
              {renderedPage.pageNumber}/{renderedPage.pageCount}
            </span>
            <button
              type="button"
              disabled={renderedPage.pageNumber >= renderedPage.pageCount}
              onClick={() => onPageChange(renderedPage.pageNumber + 1)}
              className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              aria-label="下一页"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {report && (
          <div role="group" aria-label="图面标注显示" className="flex gap-1 p-1 rounded-2xl bg-white/10">
            {(
              [
                { id: 'defects', label: `红区 (${defectHighlightCount})` },
                { id: 'all', label: '全部框' },
                { id: 'hidden', label: '隐藏' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={overlayMode === opt.id}
                onClick={() => {
                  setOverlayMode(opt.id);
                  if (opt.id !== 'hidden') onSelectCheckId(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  overlayMode === opt.id
                    ? opt.id === 'defects' && defectHighlightCount > 0
                      ? 'bg-[#D92D36] text-white'
                      : 'bg-white text-[#0B1220]'
                    : 'text-[#B8C3DA] hover:bg-white/10 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Drafting Viewport */}
      <div
        ref={viewportRef}
        className={`relative flex-1 min-h-0 overflow-hidden stage-grid-bg flex items-center justify-center select-none pl-24 pr-4 ${
          isDrawMode ? 'cursor-crosshair' : isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onWheel={handleWheel}
        onMouseDown={handleViewportMouseDown}
        onMouseMove={handleViewportMouseMove}
        onMouseUp={handleViewportMouseUp}
        onMouseLeave={handleViewportMouseUp}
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
        {/* V2.0.0 左侧悬浮工具栏：高频的「框选批注」做成大按钮 */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute left-3 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-1.5 p-2 rounded-[26px] bg-[#0B1220]/90 border border-white/10"
        >
          <button
            type="button"
            disabled={!renderedPage || isRenderingPdf}
            aria-pressed={isDrawMode}
            onClick={() => {
              setIsDrawMode((v) => !v);
              setPendingBox(null);
              setDrawingBox(null);
            }}
            title="框选批注：在图面上框出问题区域并添加批注"
            className={`w-[72px] pt-2.5 pb-2 rounded-[18px] flex flex-col items-center gap-1 text-xs font-bold leading-4 cursor-pointer disabled:opacity-40 transition-colors ${
              isDrawMode ? 'bg-[#D92D36] text-white' : 'bg-[#2D5BFF] text-white hover:bg-[#4A72FF]'
            }`}
          >
            <SquarePen className="w-8 h-8" />
            <span>{isDrawMode ? '退出框选' : '框选批注'}</span>
          </button>
          <span aria-hidden="true" className="w-9 h-px bg-white/15 my-1" />
          <button
            type="button"
            onClick={handleZoomIn}
            title="放大"
            aria-label="放大"
            className="w-12 h-12 rounded-[14px] flex items-center justify-center text-[#D2DAEC] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <ZoomIn className="w-6 h-6" />
          </button>
          <span className="text-xs leading-4 font-bold tabular-nums text-[#B8C3DA] select-none">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomOut}
            title="缩小"
            aria-label="缩小"
            className="w-12 h-12 rounded-[14px] flex items-center justify-center text-[#D2DAEC] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <ZoomOut className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            title="适配窗口"
            aria-label="适配窗口"
            className="w-12 h-12 rounded-[14px] flex items-center justify-center text-[#D2DAEC] hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <Maximize2 className="w-6 h-6" />
          </button>
        </div>

        {isDrawMode && renderedPage && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-4 py-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium rounded-xl m3-elev-2 pointer-events-none">
            手动圈选模式：在图纸任意位置按住鼠标左键拖拽画框即可添加人工批注
          </div>
        )}

        {isRenderingPdf && (
          <div className="flex flex-col items-center gap-2.5 text-slate-700 dark:text-slate-200 bg-white/95 dark:bg-[#1D212B]/95 px-6 py-5 rounded-2xl border border-[#DCE1EC] dark:border-[#2E3444] m3-elev-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#1A56DB] dark:text-[#82B1FF]" />
            <span className="text-sm font-medium">正在渲染工程图纸...</span>
          </div>
        )}

        {!isRenderingPdf && renderError && (
          <div className="max-w-md bg-white dark:bg-[#1D212B] border border-red-200 dark:border-red-900/60 rounded-2xl p-6 text-center m3-elev-2">
            <p className="text-sm font-semibold text-red-700 dark:text-red-400">PDF 图纸渲染失败</p>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{renderError}</p>
          </div>
        )}

        {/* Quiet Empty Canvas State (No duplicate upload button — upload lives exclusively in left sidebar) */}
        {!isRenderingPdf && !renderError && !renderedPage && (
          <div className="max-w-sm text-center px-8 py-9 bg-white/95 dark:bg-[#1D212B]/95 border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-2">
            <div className="w-11 h-11 mx-auto mb-3.5 rounded-2xl bg-[#D8E5FF]/70 dark:bg-[#1B386E] text-[#1A56DB] dark:text-[#82B1FF] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              尚未加载工程图纸
            </p>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              请点击上方队列里的「上传 PDF」，或直接把本地 PDF 图纸拖进来（一次最多 9 张）。
            </p>
          </div>
        )}

        {!isRenderingPdf && !renderError && renderedPage && (
          <div
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative transition-transform duration-75 ease-out p-6 max-w-full max-h-full flex items-center justify-center"
          >
            {/* Drawing Paper Sheet stays crisp white for CAD line legibility in both themes */}
            <div
              ref={sheetRef}
              onMouseDown={handleSheetMouseDown}
              className="relative bg-white m3-elev-3 border border-slate-300 dark:border-slate-700 rounded-xs"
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

              {/* Existing Audit & Manual Overlay Boxes */}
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
                      isDefect ? 'border-[2.5px]' : 'border-[1.5px]'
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
                      } left-0 px-1.5 py-0.5 text-[10px] leading-tight font-mono font-semibold whitespace-nowrap rounded-xs shadow-sm max-w-[260px] truncate ${
                        style.labelBg
                      }`}
                    >
                      {style.prefix} {h.ruleCode} {h.defectTag ? `[${h.defectTag}] ` : ''}
                      {h.label}
                    </span>
                  </button>
                );
              })}

              {/* Active Drag Selection Rectangle */}
              {(drawingBox || pendingBox) && (() => {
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
                    className={`absolute border-[2.5px] border-dashed ${previewStyle.border} ${previewStyle.bg} z-40 pointer-events-none`}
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

        {/* Floating Manual Annotation Composer (M3 Elevated Sheet) */}
        {pendingBox && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-lg bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-3 p-4"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[#EEF1F8] dark:border-[#2E3444]">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                添加手动圈选批注
              </span>
              <button
                type="button"
                onClick={() => setPendingBox(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="取消圈选"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1 bg-[#EEF1F8] dark:bg-[#171A21] p-0.5 rounded-xl">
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
                    className={`m3-interactive px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      manualStatus === st.id
                        ? st.id === 'fail'
                          ? 'bg-red-600 text-white'
                          : st.id === 'pass'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-amber-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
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
                  className="px-2.5 py-1.5 border border-[#DCE1EC] dark:border-[#394156] rounded-xl text-xs text-slate-900 dark:text-slate-100 bg-white dark:bg-[#171A21] focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF]"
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
                placeholder="输入简洁批注说明（如：孔缺十字中心线 / 此处尺寸已核对通过）"
                className="flex-1 px-3 py-1.5 text-xs border border-[#DCE1EC] dark:border-[#394156] rounded-xl bg-white dark:bg-[#171A21] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF]"
              />
              <button
                type="button"
                onClick={handleConfirmManualAnnotation}
                className="m3-interactive inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-xl m3-elev-1 whitespace-nowrap cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>保存批注</span>
              </button>
            </div>
          </div>
        )}

        {/* Quiet bottom-left legend */}
        {renderedPage && !isRenderingPdf && !pendingBox && (
          <div className="absolute bottom-9 left-24 px-3 py-1.5 bg-white/95 dark:bg-[#1D212B]/95 border border-[#DCE1EC] dark:border-[#2E3444] rounded-xl m3-elev-1 text-[11px] text-slate-600 dark:text-slate-300 pointer-events-none flex items-center gap-2.5">
            <span>{isDrawMode ? '拖拽圈选添加批注' : '拖拽平移 · Ctrl+滚轮缩放'}</span>
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <span className="text-red-700 dark:text-red-400 font-medium">红区：异常/漏标</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">绿区：通过</span>
          </div>
        )}

        {isAuditing && (
          <div className="absolute inset-0 bg-slate-900/20 dark:bg-black/45 backdrop-blur-[2px] flex items-center justify-center z-30">
            <div className="bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl px-6 py-4 m3-elev-3 flex items-center gap-3.5">
              <Loader2 className="w-5 h-5 animate-spin text-[#1A56DB] dark:text-[#82B1FF] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  正在执行自动审图
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  核验标题栏、材质表处/硬度、视图与包络尺寸、板厚、销孔及中心线...
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
