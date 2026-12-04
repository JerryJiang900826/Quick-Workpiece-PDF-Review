import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  MinusCircle,
  Pencil,
  Play,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AuditCheckItem,
  AuditReport,
  AuditStatus,
  DEFECT_CATEGORY_OPTIONS,
  DefectCategory,
  PART_CATEGORY_LABELS,
  STATUS_LABELS,
  TitleBlockFieldIssue,
} from '../shared/auditTypes';
import { downloadAuditReportCsv, downloadAuditReportJson } from '../utils/pdfUtils';

export interface CheckEditPatch {
  status: AuditStatus;
  defectCategory?: DefectCategory;
  summary: string;
  suggestion?: string;
}

interface AuditReportPanelProps {
  report: AuditReport | null;
  isAuditing: boolean;
  auditError: string | null;
  activeCheckId: string | null;
  onSelectCheckId: (id: string | null) => void;
  onRunAudit: () => void;
  onUpdateCheck: (checkId: string, patch: CheckEditPatch) => void;
  onDeleteCheck: (checkId: string) => void;
  hasActiveDrawing: boolean;
}

type StatusFilter = 'all' | 'fail' | 'warning' | 'pass';
type DockTab = 'conclusions' | 'title_block';

const STATUS_SORT_ORDER: Record<AuditStatus, number> = {
  fail: 0,
  warning: 1,
  pass: 2,
  na: 3,
};

function StatusIcon({ status, className = 'w-4 h-4' }: { status: AuditStatus; className?: string }) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 className={`${className} text-emerald-700 dark:text-emerald-400 shrink-0`} />;
    case 'fail':
      return <XCircle className={`${className} text-red-600 dark:text-red-400 shrink-0`} />;
    case 'warning':
      return <AlertTriangle className={`${className} text-amber-600 dark:text-amber-400 shrink-0`} />;
    case 'na':
      return <MinusCircle className={`${className} text-slate-400 dark:text-slate-500 shrink-0`} />;
  }
}

function statusTextColor(status: AuditStatus): string {
  switch (status) {
    case 'pass':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'fail':
      return 'text-red-700 dark:text-red-400';
    case 'warning':
      return 'text-amber-700 dark:text-amber-400';
    case 'na':
      return 'text-slate-500 dark:text-slate-400';
  }
}

export const AuditReportPanel: React.FC<AuditReportPanelProps> = ({
  report,
  isAuditing,
  auditError,
  activeCheckId,
  onSelectCheckId,
  onRunAudit,
  onUpdateCheck,
  onDeleteCheck,
  hasActiveDrawing,
}) => {
  const [dockTab, setDockTab] = useState<DockTab>('conclusions');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [dockHeight, setDockHeight] = useState<number>(224);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<AuditStatus>('pass');
  const [editCategory, setEditCategory] = useState<DefectCategory>('漏标');
  const [editSummary, setEditSummary] = useState('');
  const [editSuggestion, setEditSuggestion] = useState('');

  const resizingRef = useRef<{ startY: number; startHeight: number } | null>(null);

  // Auto-expand bottom CAD prompt dock whenever a new report finishes or fails
  useEffect(() => {
    if (report || auditError) {
      setIsCollapsed(false);
    }
  }, [report?.id, auditError]);

  // Vertical resize handle for the CAD bottom dock
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const delta = resizingRef.current.startY - e.clientY;
      const next = Math.max(140, Math.min(440, resizingRef.current.startHeight + delta));
      setDockHeight(next);
    };
    const handleUp = () => {
      resizingRef.current = null;
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, []);

  const sortedChecks = useMemo<AuditCheckItem[]>(() => {
    if (!report) return [];
    const list =
      filter === 'all' ? [...report.checks] : report.checks.filter((c) => c.status === filter);
    return list.sort((a, b) => STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status]);
  }, [report, filter]);

  const defectChecks = useMemo(
    () => (report ? report.checks.filter((c) => c.status === 'fail' || c.status === 'warning') : []),
    [report],
  );

  const defectCategorySummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of defectChecks) {
      const cat = c.defectCategory || (c.status === 'fail' ? '漏标' : '需复核');
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [defectChecks]);

  const beginEdit = (item: AuditCheckItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(item.id);
    setEditStatus(item.status);
    setEditCategory(item.defectCategory || '漏标');
    setEditSummary(item.summary);
    setEditSuggestion(item.suggestion || '');
    onSelectCheckId(item.id);
  };

  const saveEdit = (checkId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const cleanedSummary = editSummary.trim();
    onUpdateCheck(checkId, {
      status: editStatus,
      defectCategory: editStatus === 'pass' || editStatus === 'na' ? undefined : editCategory,
      summary:
        cleanedSummary ||
        (editStatus === 'pass'
          ? '绿区：人工确认通过'
          : editStatus === 'na'
            ? '不适用（人工调整）'
            : `${editCategory}（人工修订）`),
      suggestion: editSuggestion.trim() || undefined,
    });
    setEditingId(null);
  };

  // Compact CAD Command Prompt Bar when Auditing
  if (isAuditing) {
    return (
      <section className="shrink-0 border-t border-[#DCE1EC] dark:border-[#2E3444] bg-white dark:bg-[#171A21] px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs min-w-0">
          <Loader2 className="w-4 h-4 animate-spin text-[#1A56DB] dark:text-[#82B1FF] shrink-0" />
          <span className="font-mono font-semibold text-[#1A56DB] dark:text-[#82B1FF] shrink-0">
            审图提示:
          </span>
          <span className="text-slate-700 dark:text-slate-200 truncate">
            正在核验标题栏、材质表处/硬度、视图与包络尺寸、板厚、销孔及中心线...
          </span>
        </div>
      </section>
    );
  }

  // Compact CAD Error Bar
  if (auditError) {
    return (
      <section className="shrink-0 border-t border-red-200 dark:border-red-900/60 bg-red-50/90 dark:bg-red-950/35 px-4 py-2.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
          <span className="font-semibold text-red-900 dark:text-red-200 shrink-0">审图异常:</span>
          <span className="text-red-800 dark:text-red-300 truncate" title={auditError}>
            {auditError}
          </span>
        </div>
        <button
          type="button"
          onClick={onRunAudit}
          className="m3-interactive px-3 py-1 text-xs font-medium text-white bg-red-700 hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
        >
          重试审核
        </button>
      </section>
    );
  }

  // Compact CAD Standby Prompt Bar (replaces the old bulky right sidebar!)
  if (!report) {
    return (
      <section className="shrink-0 border-t border-[#DCE1EC] dark:border-[#2E3444] bg-[#F8F9FD] dark:bg-[#171A21] px-4 py-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
          <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 shrink-0">
            审图提示:
          </span>
          <span className="truncate">
            {hasActiveDrawing
              ? '图纸已就绪，点击「开始审核」执行自动查漏查错，或使用顶部「手动圈选」在图面直接标注。'
              : '请从左侧列表底部上传或拖拽 PDF 图纸，审图结论将直接在此底部提示栏呈现。'}
          </span>
        </div>
        {hasActiveDrawing && (
          <button
            type="button"
            onClick={onRunAudit}
            className="m3-interactive inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>开始审核</span>
          </button>
        )}
      </section>
    );
  }

  const tb = report.extraction.titleBlock;
  const env = report.extraction.envelopeDimensions;
  const va = report.extraction.viewsAnalysis;

  const fieldIssueMap = new Map<string, TitleBlockFieldIssue>();
  let titleBlockErrorCount = 0;
  for (const fi of report.titleBlockIssues ?? []) {
    fieldIssueMap.set(fi.fieldKey, fi);
    if (fi.status === 'error' || fi.status === 'missing') titleBlockErrorCount++;
  }

  const envelopeSummary =
    report.resolvedCategory === 'lathe' && env.outerDiameter
      ? `${env.outerDiameter} × ${env.length || '?'}`
      : `${env.length || '?'} × ${env.width || '?'} × ${env.height || '?'}`;

  const signerText =
    [tb.drawnBy, tb.checkedBy, tb.approvedBy].filter((v) => v && !/^[-—–\s]+$/.test(v)).join(' / ') ||
    null;

  const titleFields: Array<{ key: string; label: string; value: string | null | undefined }> = [
    { key: 'drawingNumber', label: '图号', value: tb.drawingNumber },
    { key: 'material', label: '材质', value: tb.material },
    { key: 'surfaceTreatment', label: '表处', value: tb.surfaceTreatment },
    { key: 'hardnessInTitleBlock', label: '硬度', value: tb.hardnessInTitleBlock },
    { key: 'scale', label: '比例', value: tb.scale },
    { key: 'revision', label: '版本', value: tb.revision },
    { key: 'drawnBy', label: '签名', value: signerText },
    {
      key: 'qtySize',
      label: '数量/图幅',
      value: [tb.quantity ? `QTY ${tb.quantity}` : null, tb.sheetSize].filter(Boolean).join(' · ') || null,
    },
  ];

  const headerTint =
    report.overallStatus === 'fail'
      ? 'bg-red-50/90 dark:bg-red-950/35 border-red-200 dark:border-red-900/60'
      : report.overallStatus === 'warning'
        ? 'bg-amber-50/85 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60'
        : 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-900/60';

  return (
    <section
      style={{ height: isCollapsed ? '42px' : `${dockHeight}px` }}
      className="shrink-0 border-t border-[#DCE1EC] dark:border-[#2E3444] bg-white dark:bg-[#171A21] flex flex-col overflow-hidden transition-[height] duration-150"
    >
      {/* Draggable Top Resize Edge (CAD Command Dock Handle) */}
      {!isCollapsed && (
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            resizingRef.current = { startY: e.clientY, startHeight: dockHeight };
          }}
          className="h-1.5 w-full cursor-ns-resize bg-transparent hover:bg-[#1A56DB]/25 dark:hover:bg-[#82B1FF]/30 transition-colors shrink-0"
          title="上下拖拽调整底部审图提示框高度"
        />
      )}

      {/* CAD Bottom Prompt Dock Header Bar */}
      <div
        className={`px-4 py-1.5 border-b shrink-0 flex flex-wrap items-center justify-between gap-3 ${headerTint}`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsCollapsed((v) => !v)}
            className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded cursor-pointer"
            title={isCollapsed ? '展开审图结论' : '折叠审图结论'}
            aria-label={isCollapsed ? '展开审图结论' : '折叠审图结论'}
          >
            {isCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          <StatusIcon status={report.overallStatus} className="w-4 h-4" />

          <span className={`text-xs font-bold whitespace-nowrap ${statusTextColor(report.overallStatus)}`}>
            {report.overallStatus === 'pass'
              ? '审图结论：绿区 · 通过'
              : report.overallStatus === 'fail'
                ? `审图结论：红区 · ${report.failCount} 项异常`
                : `审图结论：需复核 · ${report.warningCount} 项`}
          </span>

          {/* Concise Defect Category Breakdown */}
          {defectCategorySummary.length > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                |
              </span>
              <div className="text-xs font-semibold text-red-800 dark:text-red-300 flex items-center gap-1.5">
                {defectCategorySummary.map(([cat, count], idx) => (
                  <React.Fragment key={cat}>
                    {idx > 0 && <span className="text-red-300 dark:text-red-700">·</span>}
                    <span className="tabular-nums">
                      {cat}({count})
                    </span>
                  </React.Fragment>
                ))}
              </div>
            </>
          )}

          {/* Quiet Inline Part Metadata */}
          <span className="hidden md:inline text-slate-300 dark:text-slate-600" aria-hidden="true">
            |
          </span>
          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums truncate">
            <span>{PART_CATEGORY_LABELS[report.resolvedCategory]}</span>
            <span aria-hidden="true">·</span>
            <span>{va.viewCount > 0 ? `${va.viewCount} 视图` : '-'}</span>
            <span aria-hidden="true">·</span>
            <span
              className={!env.isComplete && va.viewCount > 0 ? 'text-red-700 dark:text-red-400 font-semibold' : ''}
              title={envelopeSummary}
            >
              {va.viewCount > 0 ? envelopeSummary : '-'}
            </span>
          </div>
        </div>

        {/* Right Controls: Tab Switch + Status Filters + Export */}
        <div className="flex items-center gap-2 shrink-0">
          {!isCollapsed && (
            <>
              <div className="flex items-center gap-0.5 bg-white/80 dark:bg-[#1D212B] p-0.5 rounded-lg border border-[#DCE1EC]/90 dark:border-[#2E3444]">
                <button
                  type="button"
                  onClick={() => setDockTab('conclusions')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    dockTab === 'conclusions'
                      ? 'bg-[#1A56DB] dark:bg-[#3B76F6] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  审图结论 ({report.checks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('title_block')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    dockTab === 'title_block'
                      ? 'bg-[#1A56DB] dark:bg-[#3B76F6] text-white'
                      : titleBlockErrorCount > 0
                        ? 'text-red-700 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  标题栏字段{titleBlockErrorCount > 0 ? ` (${titleBlockErrorCount}异常)` : ''}
                </button>
              </div>

              {dockTab === 'conclusions' && (
                <div className="flex items-center gap-0.5 bg-white/80 dark:bg-[#1D212B] p-0.5 rounded-lg border border-[#DCE1EC]/90 dark:border-[#2E3444]">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'fail', label: '红区' },
                      { id: 'warning', label: '复核' },
                      { id: 'pass', label: '绿区' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        filter === tab.id
                          ? tab.id === 'fail'
                            ? 'bg-red-600 text-white'
                            : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => downloadAuditReportCsv(report)}
              className="m3-interactive inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-lg cursor-pointer"
              title="导出 Excel/CSV 审图单"
            >
              <FileSpreadsheet className="w-3 h-3" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => downloadAuditReportJson(report)}
              className="m3-interactive inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-lg cursor-pointer"
              title="导出 JSON 数据"
            >
              <Download className="w-3 h-3" />
              <span>JSON</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable CAD Console Body */}
      {!isCollapsed && (
        <div className="flex-1 overflow-y-auto bg-[#F8F9FD] dark:bg-[#13161D]">
          {dockTab === 'title_block' ? (
            <div className="p-3.5 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              {titleFields.map((field) => {
                const isBlank = !field.value || /^[-—–\s]+$/.test(field.value);
                const issue = fieldIssueMap.get(field.key);
                const isError = issue?.status === 'error' || issue?.status === 'missing';
                const isWarn = issue?.status === 'warning';

                return (
                  <div
                    key={field.key}
                    className={`px-3 py-2 rounded-xl border ${
                      isError
                        ? 'border-red-200 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/35'
                        : 'border-[#DCE1EC] dark:border-[#2E3444] bg-white dark:bg-[#1D212B]'
                    }`}
                    title={issue?.reason || field.value || '无'}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={
                          isError
                            ? 'text-red-700 dark:text-red-400 font-semibold shrink-0'
                            : 'text-slate-500 dark:text-slate-400 shrink-0'
                        }
                      >
                        {field.label}
                      </span>
                      <span
                        className={`font-mono text-right truncate ${
                          isError
                            ? 'text-red-700 dark:text-red-300 font-bold'
                            : isWarn
                              ? 'text-amber-700 dark:text-amber-300 font-semibold'
                              : isBlank
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100 font-medium'
                        }`}
                      >
                        {isBlank ? (isError ? '缺信息' : '无') : field.value}
                      </span>
                    </div>
                    {(isError || isWarn) && issue?.reason && (
                      <div
                        className={`mt-0.5 text-[10px] leading-tight ${
                          isError
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {issue.reason}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : sortedChecks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              当前筛选无记录
            </div>
          ) : (
            <ol className="divide-y divide-[#E6EAF3] dark:divide-[#262B38]">
              {sortedChecks.map((item, idx) => {
                const isSelected = activeCheckId === item.id;
                const isEditing = editingId === item.id;
                const isFail = item.status === 'fail';
                const isWarn = item.status === 'warning';

                return (
                  <li
                    key={item.id}
                    onClick={() => !isEditing && onSelectCheckId(isSelected ? null : item.id)}
                    className={`px-4 py-2 transition-colors ${
                      isEditing ? 'bg-[#D8E5FF]/35 dark:bg-[#1B386E]/35' : 'cursor-pointer'
                    } ${
                      !isEditing &&
                      (isSelected
                        ? isFail
                          ? 'bg-red-50 dark:bg-red-950/50'
                          : isWarn
                            ? 'bg-amber-50 dark:bg-amber-950/40'
                            : 'bg-[#D8E5FF]/55 dark:bg-[#1B386E]/55'
                        : isFail
                          ? 'bg-red-50/35 dark:bg-red-950/20 hover:bg-red-50/75 dark:hover:bg-red-950/35'
                          : 'hover:bg-[#EEF1F8]/75 dark:hover:bg-[#1D212B]')
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <span
                          className={`font-mono font-semibold tabular-nums w-5 shrink-0 ${
                            isFail
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {idx + 1}.
                        </span>
                        <StatusIcon status={item.status} className="w-3.5 h-3.5" />
                        <span
                          className={`font-semibold whitespace-nowrap shrink-0 ${
                            isFail
                              ? 'text-red-950 dark:text-red-200'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {item.title}
                        </span>
                        {item.defectCategory && item.status !== 'pass' && (
                          <span className="text-[11px] font-semibold text-red-700 dark:text-red-400 whitespace-nowrap shrink-0">
                            [{item.defectCategory}]
                          </span>
                        )}
                        {!isEditing && (
                          <span
                            className={`truncate ${
                              isFail
                                ? 'text-red-900 dark:text-red-200/90 font-medium'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                            title={item.summary}
                          >
                            {item.summary}
                          </span>
                        )}
                        {(item.isManual || item.isManuallyEdited) && (
                          <span className="text-[11px] text-[#1A56DB] dark:text-[#82B1FF] whitespace-nowrap shrink-0">
                            · {item.isManual ? '人工圈选' : '已修订'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${statusTextColor(
                            item.status,
                          )}`}
                        >
                          {STATUS_LABELS[item.status]}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => beginEdit(item, e)}
                          className="p-1 text-slate-400 dark:text-slate-500 hover:text-[#1A56DB] dark:hover:text-[#82B1FF] rounded-lg transition-colors cursor-pointer"
                          title="手动修改批注结论或状态"
                          aria-label={`修改 ${item.title}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {item.isManual && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (editingId === item.id) setEditingId(null);
                              onDeleteCheck(item.id);
                            }}
                            className="p-1 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                            title="删除此人工批注"
                            aria-label="删除此人工批注"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Horizontal Edit Form inside CAD Bottom Dock */}
                    {isEditing && (
                      <div
                        className="mt-2 pl-7 flex flex-wrap items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as AuditStatus)}
                          className="px-2.5 py-1 text-xs border border-[#DCE1EC] dark:border-[#394156] rounded-lg bg-white dark:bg-[#1D212B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF]"
                        >
                          <option value="fail">红区·异常</option>
                          <option value="pass">绿区·通过</option>
                          <option value="warning">需复核</option>
                          <option value="na">不适用</option>
                        </select>

                        {editStatus !== 'pass' && editStatus !== 'na' && (
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as DefectCategory)}
                            className="px-2.5 py-1 text-xs border border-[#DCE1EC] dark:border-[#394156] rounded-lg bg-white dark:bg-[#1D212B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF]"
                          >
                            {DEFECT_CATEGORY_OPTIONS.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        )}

                        <input
                          type="text"
                          value={editSummary}
                          onChange={(e) => setEditSummary(e.target.value)}
                          placeholder="输入修订后的简洁结论"
                          className="flex-1 min-w-[200px] px-2.5 py-1 text-xs border border-[#DCE1EC] dark:border-[#394156] rounded-lg bg-white dark:bg-[#1D212B] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF]"
                        />

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(null);
                          }}
                          className="m3-interactive inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-lg cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>取消</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => saveEdit(item.id, e)}
                          className="m3-interactive inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-lg cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>保存修订</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
};
