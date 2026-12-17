import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCheck,
  CheckCircle2,
  Loader2,
  MinusCircle,
  Pencil,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AuditCheckItem,
  AuditReport,
  AuditStatus,
  CheckReviewDisposition,
  DEFECT_CATEGORY_OPTIONS,
  DefectCategory,
  ManualSignOff,
  ManualSignOffDecision,
  PART_CATEGORY_LABELS,
  STATUS_LABELS,
  TitleBlockFieldIssue,
} from '../shared/auditTypes';
import {
  downloadAuditReportCsv,
  downloadAuditReportJson,
  SIGN_OFF_LABELS,
} from '../utils/pdfUtils';
import {
  IconCsvSheet,
  IconJsonFile,
  IconSignOffStamp,
} from './EngineeringIcons';

export interface CheckEditPatch {
  status: AuditStatus;
  defectCategory?: DefectCategory;
  summary: string;
  suggestion?: string;
}

interface AuditReportPanelProps {
  report: AuditReport | null;
  isAuditing: boolean;
  progressMessage?: string | null;
  auditError: string | null;
  activeCheckId: string | null;
  onSelectCheckId: (id: string | null) => void;
  onRunAudit: () => void;
  onStartManualReview: () => void;
  onUpdateCheck: (checkId: string, patch: CheckEditPatch) => void;
  onSetDisposition: (checkId: string, disposition: CheckReviewDisposition) => void;
  onUpdateSignOff: (signOff: ManualSignOff) => void;
  onDeleteCheck: (checkId: string) => void;
  hasActiveDrawing: boolean;
}

type StatusFilter = 'all' | 'fail' | 'warning' | 'pass';
type InspectorTab = 'conclusions' | 'title_block' | 'sign_off';

const STATUS_SORT_ORDER: Record<AuditStatus, number> = {
  fail: 0,
  warning: 1,
  pass: 2,
  na: 3,
};

function StatusIcon({ status, className = 'w-4 h-4' }: { status: AuditStatus; className?: string }) {
  switch (status) {
    case 'pass':
      return <CheckCircle2 className={`${className} text-emerald-600 dark:text-emerald-400 shrink-0`} />;
    case 'fail':
      return <XCircle className={`${className} text-red-600 dark:text-red-400 shrink-0`} />;
    case 'warning':
      return <AlertTriangle className={`${className} text-amber-500 dark:text-amber-400 shrink-0`} />;
    case 'na':
      return <MinusCircle className={`${className} text-slate-400 dark:text-slate-500 shrink-0`} />;
  }
}

function statusTextColor(status: AuditStatus): string {
  switch (status) {
    case 'pass':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'fail':
      return 'text-red-600 dark:text-red-400';
    case 'warning':
      return 'text-amber-600 dark:text-amber-400';
    case 'na':
      return 'text-slate-500 dark:text-slate-400';
  }
}

export const AuditReportPanel: React.FC<AuditReportPanelProps> = ({
  report,
  isAuditing,
  progressMessage,
  auditError,
  activeCheckId,
  onSelectCheckId,
  onRunAudit,
  onStartManualReview,
  onUpdateCheck,
  onSetDisposition,
  onUpdateSignOff,
  onDeleteCheck,
  hasActiveDrawing,
}) => {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('conclusions');
  const [filter, setFilter] = useState<StatusFilter>('all');
  // Compact default width (296px) to maximize drawing canvas real estate
  const [panelWidth, setPanelWidth] = useState<number>(296);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<AuditStatus>('pass');
  const [editCategory, setEditCategory] = useState<DefectCategory>('漏标');
  const [editSummary, setEditSummary] = useState('');
  const [editSuggestion, setEditSuggestion] = useState('');

  const [signDecision, setSignDecision] = useState<ManualSignOffDecision>('pending');
  const [signReviewer, setSignReviewer] = useState<string>(() => {
    try {
      return localStorage.getItem('mech_audit_reviewer_name_v1') || '';
    } catch {
      return '';
    }
  });
  const [signNote, setSignNote] = useState('');
  const [signSavedHint, setSignSavedHint] = useState(false);

  const resizingRef = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    if (report?.manualSignOff) {
      setSignDecision(report.manualSignOff.decision);
      if (report.manualSignOff.reviewer) setSignReviewer(report.manualSignOff.reviewer);
      setSignNote(report.manualSignOff.note || '');
    } else {
      setSignDecision('pending');
      setSignNote('');
    }
    setSignSavedHint(false);
    setEditingId(null);
  }, [report?.id]);

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const delta = resizingRef.current.startX - e.clientX;
      const next = Math.max(256, Math.min(460, resizingRef.current.startWidth + delta));
      setPanelWidth(next);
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
    () =>
      report
        ? report.checks.filter(
            (c) =>
              c.reviewDisposition !== 'false_positive' &&
              (c.status === 'fail' || c.status === 'warning'),
          )
        : [],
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

  const renderPanelShell = (body: React.ReactNode, headerExtra?: React.ReactNode) => (
    <aside
      style={{ width: `${panelWidth}px` }}
      className="relative shrink-0 h-full bg-white dark:bg-[#141822] border-l border-[#E5E8F0] dark:border-[#252E42] flex flex-col min-h-0 overflow-hidden"
    >
      {/* Left Resize Edge */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          resizingRef.current = { startX: e.clientX, startWidth: panelWidth };
        }}
        className="absolute left-0 top-0 bottom-0 w-1 cursor-ew-resize hover:bg-[#2D5BFF]/40 transition-colors z-20"
        title="左右拖拽调整检视器宽度"
      />

      {/* Compact 48px Header */}
      <div className="h-[48px] px-3 border-b border-[#E5E8F0] dark:border-[#252E42] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <h3 className="typo-h3 text-slate-900 dark:text-slate-100 whitespace-nowrap">审图结果</h3>
          {report?.durationMs && (
            <span className="px-1.5 py-0.5 rounded-md bg-[#F3F4F8] dark:bg-[#1B2130] text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {report.cached ? '缓存' : `${(report.durationMs / 1000).toFixed(1)}s`}
            </span>
          )}
        </div>
        {headerExtra}
      </div>

      {body}
    </aside>
  );

  // State 1: Auditing
  if (isAuditing) {
    return renderPanelShell(
      <div className="flex-1 p-3.5 flex flex-col justify-center">
        <div className="rounded-2xl border border-[#2D5BFF]/30 bg-[#E4EAFF]/60 dark:bg-[#2E1D12]/50 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#2D5BFF] shrink-0" />
            <span className="typo-h3 text-slate-900 dark:text-slate-100">AI 审图进行中</span>
          </div>
          <p className="typo-caption text-slate-600 dark:text-slate-300 leading-relaxed">
            {progressMessage || '正在解析矢量文字、孔中心线与标题栏规范...'}
          </p>
        </div>
      </div>,
    );
  }

  // State 2: Error
  if (auditError) {
    return renderPanelShell(
      <div className="flex-1 p-3.5 flex flex-col justify-center">
        <div className="rounded-2xl border border-red-200 dark:border-red-900 bg-red-50/75 dark:bg-red-950/35 p-4 space-y-3">
          <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
            <XCircle className="w-4 h-4 shrink-0" />
            <span className="typo-h3">自动审图异常</span>
          </div>
          <p className="typo-caption text-red-800 dark:text-red-300 leading-relaxed break-words">
            {auditError}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRunAudit}
              className="flat-btn flex-1 py-1.5 px-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[12px] font-semibold cursor-pointer"
            >
              重试审核
            </button>
            <button
              type="button"
              onClick={onStartManualReview}
              className="flat-btn flex-1 py-1.5 px-2.5 rounded-xl border border-[#D1D7E4] dark:border-[#34415C] bg-white dark:bg-[#141822] text-slate-700 dark:text-slate-200 text-[12px] font-semibold cursor-pointer"
            >
              转手审
            </button>
          </div>
        </div>
      </div>,
    );
  }

  // State 3: Standby (Clean, minimal, ZERO duplicate audit/rule buttons)
  if (!report) {
    return renderPanelShell(
      <div className="flex-1 p-4 flex flex-col justify-center">
        <div className="ios-card bg-[#F7F8FA] dark:bg-[#1C2230]/70 p-4 text-center space-y-2">
          <h4 className="typo-h3 text-slate-900 dark:text-slate-100">
            {hasActiveDrawing ? '等待开始审核' : '尚未加载图纸'}
          </h4>
          <p className="text-[12px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {hasActiveDrawing
              ? '请点击顶部「审当前图」「手审」或「批审」启动审图，结论与人工签核将在此实时呈现。'
              : '请从左侧队列导入工程图 PDF 或直接拖入画布，审图完成后结论将自动展开。'}
          </p>
        </div>
      </div>,
    );
  }

  // State 4: Report available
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
    { key: 'surfaceTreatment', label: '表面处理', value: tb.surfaceTreatment },
    { key: 'hardnessInTitleBlock', label: '硬度要求', value: tb.hardnessInTitleBlock },
    { key: 'scale', label: '比例', value: tb.scale },
    { key: 'revision', label: '版本号', value: tb.revision },
    { key: 'drawnBy', label: '签字栏', value: signerText },
    {
      key: 'qtySize',
      label: '数量/图幅',
      value: [tb.quantity ? `QTY ${tb.quantity}` : null, tb.sheetSize].filter(Boolean).join(' · ') || null,
    },
  ];

  const exportButtons = (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => downloadAuditReportCsv(report)}
        className="flat-btn inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-[#F5F6FA] dark:bg-[#1B2130] border border-[#E5E8F0] dark:border-[#252E42] hover:bg-[#EBEDF3] rounded-lg cursor-pointer"
        title="导出 CSV 审图报告"
      >
        <IconCsvSheet className="w-3.5 h-3.5" />
        <span>CSV</span>
      </button>
      <button
        type="button"
        onClick={() => downloadAuditReportJson(report)}
        className="flat-btn inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-[#F5F6FA] dark:bg-[#1B2130] border border-[#E5E8F0] dark:border-[#252E42] hover:bg-[#EBEDF3] rounded-lg cursor-pointer"
        title="导出 JSON 数据"
      >
        <IconJsonFile className="w-3.5 h-3.5" />
        <span>JSON</span>
      </button>
    </div>
  );

  return renderPanelShell(
    <>
      {/* Compact Xiaomi-style KPI Counter Strip */}
      <div className="p-2.5 border-b border-[#E5E8F0] dark:border-[#252E42] space-y-2 shrink-0">
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              {
                id: 'fail' as const,
                label: '红区',
                count: report.failCount,
                activeCls: 'border-red-500 bg-red-50 dark:bg-red-950/45',
                numCls: 'text-red-600 dark:text-red-400',
              },
              {
                id: 'warning' as const,
                label: '复核',
                count: report.warningCount,
                activeCls: 'border-amber-500 bg-amber-50 dark:bg-amber-950/45',
                numCls: 'text-amber-600 dark:text-amber-400',
              },
              {
                id: 'pass' as const,
                label: '绿区',
                count: report.passCount,
                activeCls: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/45',
                numCls: 'text-emerald-600 dark:text-emerald-400',
              },
            ]
          ).map((m) => {
            const isSelectedFilter = inspectorTab === 'conclusions' && filter === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setInspectorTab('conclusions');
                  setFilter((prev) => (prev === m.id ? 'all' : m.id));
                }}
                className={`flat-btn px-2 py-1.5 rounded-xl border text-center cursor-pointer ${
                  isSelectedFilter
                    ? m.activeCls
                    : 'border-[#E5E8F0] dark:border-[#252E42] bg-[#F5F6FA] dark:bg-[#1B2130]/75 hover:bg-[#EBEDF3]'
                }`}
              >
                <div className={`text-[15px] leading-tight font-mono font-bold tabular-nums ${m.numCls}`}>
                  {m.count}
                </div>
                <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                  {m.label}
                </div>
              </button>
            );
          })}
        </div>

        {report.manualSignOff && report.manualSignOff.decision !== 'pending' && (
          <div className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300 truncate">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              {SIGN_OFF_LABELS[report.manualSignOff.decision]}
              {report.manualSignOff.reviewer ? `·${report.manualSignOff.reviewer}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setInspectorTab('sign_off')}
              className="text-[#2D5BFF] font-semibold hover:underline shrink-0 cursor-pointer"
            >
              改
            </button>
          </div>
        )}
      </div>

      {/* Compact 3-Tab Switcher */}
      <div className="px-2.5 border-b border-[#E5E8F0] dark:border-[#252E42] flex items-center justify-between text-[12px] font-semibold shrink-0 bg-white dark:bg-[#141822]">
        {(
          [
            { id: 'conclusions', label: `结论(${report.checks.length})` },
            {
              id: 'title_block',
              label: `标题栏${titleBlockErrorCount > 0 ? `(${titleBlockErrorCount})` : ''}`,
              alert: titleBlockErrorCount > 0,
            },
            { id: 'sign_off', label: '人工签核' },
          ] as Array<{ id: InspectorTab; label: string; alert?: boolean }>
        ).map((tab) => {
          const active = inspectorTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInspectorTab(tab.id)}
              className={`relative py-2 px-1 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'text-[#2D5BFF]'
                  : tab.alert
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#2D5BFF]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto bg-[#F4F5F8] dark:bg-[#0C0F16]">
        {inspectorTab === 'conclusions' && (
          <div className="p-2.5 space-y-2">
            {/* Compact Filter Row */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="inline-flex items-center gap-0.5 bg-white dark:bg-[#141822] p-0.5 rounded-xl border border-[#E5E8F0] dark:border-[#252E42]">
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'fail', label: '红' },
                    { id: 'warning', label: '复核' },
                    { id: 'pass', label: '绿' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded-lg cursor-pointer ${
                      filter === tab.id
                        ? tab.id === 'fail'
                          ? 'bg-red-600 text-white'
                          : 'bg-[#151821] dark:bg-slate-100 text-white dark:text-slate-900'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {activeCheckId && (
                <button
                  type="button"
                  onClick={() => onSelectCheckId(null)}
                  className="text-[11px] font-semibold text-[#2D5BFF] hover:underline cursor-pointer"
                >
                  取消聚焦
                </button>
              )}
            </div>

            {defectCategorySummary.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {defectCategorySummary.map(([cat, count]) => (
                  <span
                    key={cat}
                    className="px-1.5 py-0.5 rounded-md border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-[10px] font-semibold text-red-700 dark:text-red-300 font-mono"
                  >
                    {cat}×{count}
                  </span>
                ))}
              </div>
            )}

            {sortedChecks.length === 0 ? (
              <div className="py-10 text-center typo-caption text-slate-500 bg-white dark:bg-[#141822] rounded-xl border border-[#E5E8F0] dark:border-[#252E42]">
                当前筛选无记录
              </div>
            ) : (
              <ol className="space-y-1.5">
                {sortedChecks.map((item, idx) => {
                  const isSelected = activeCheckId === item.id;
                  const isEditing = editingId === item.id;
                  const isFalsePositive = item.reviewDisposition === 'false_positive';
                  const isVerified = item.reviewDisposition === 'verified';
                  const isFail = !isFalsePositive && item.status === 'fail';
                  const isWarn = !isFalsePositive && item.status === 'warning';

                  const leftBar = isFalsePositive
                    ? 'bg-slate-300 dark:bg-slate-600'
                    : isFail
                      ? 'bg-red-600'
                      : isWarn
                        ? 'bg-amber-500'
                        : item.status === 'pass'
                          ? 'bg-emerald-500'
                          : 'bg-slate-300 dark:bg-slate-600';

                  return (
                    <li
                      key={item.id}
                      onClick={() => !isEditing && onSelectCheckId(isSelected ? null : item.id)}
                      className={`relative pl-2.5 pr-2 py-2 rounded-xl border bg-white dark:bg-[#141822] transition-colors overflow-hidden ${
                        isFalsePositive ? 'opacity-55' : ''
                      } ${isEditing ? 'border-[#2D5BFF]' : 'cursor-pointer'} ${
                        !isEditing &&
                        (isSelected
                          ? isFail
                            ? 'border-red-500 bg-red-50/40 dark:bg-red-950/25'
                            : isWarn
                              ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/20'
                              : 'border-[#2D5BFF] bg-[#E4EAFF]/40 dark:bg-[#2E1D12]/35'
                          : 'border-[#E5E8F0] dark:border-[#252E42] hover:border-[#CBD2DF]')
                      }`}
                    >
                      <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${leftBar}`} />

                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1 min-w-0">
                          <span className="font-mono text-[10px] font-bold text-slate-400">
                            {idx + 1}.
                          </span>
                          <span className="font-mono text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                            {item.ruleCode}
                          </span>
                          <span
                            className={`text-[12px] font-semibold ${
                              isFalsePositive
                                ? 'line-through text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {item.title}
                          </span>
                          {item.defectCategory && item.status !== 'pass' && (
                            <span className="px-1 py-0.2 rounded bg-red-50 dark:bg-red-950/50 text-[10px] font-semibold text-red-700 dark:text-red-300">
                              {item.defectCategory}
                            </span>
                          )}
                        </div>
                        <StatusIcon status={item.status} className="w-3.5 h-3.5 mt-0.5" />
                      </div>

                      {!isEditing && (
                        <p
                          className={`mt-1 text-[11.5px] leading-relaxed break-words ${
                            isFalsePositive
                              ? 'line-through text-slate-500'
                              : isFail
                                ? 'text-slate-900 dark:text-slate-100 font-medium'
                                : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {item.summary}
                        </p>
                      )}

                      {!isEditing && (
                        <div className="mt-1.5 pt-1.5 border-t border-[#F3F4F8] dark:border-[#1B2130] flex items-center justify-between gap-1">
                          <span className="text-[10px] font-medium text-slate-400 truncate">
                            {isVerified
                              ? '✓ 已核实'
                              : isFalsePositive
                                ? '已标误报'
                                : item.isManual
                                  ? '人工圈选'
                                  : STATUS_LABELS[item.status]}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSetDisposition(item.id, isVerified ? 'pending' : 'verified');
                              }}
                              className={`p-1 rounded-lg cursor-pointer ${
                                isVerified
                                  ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50'
                                  : 'text-slate-400 hover:text-emerald-600 hover:bg-[#F3F4F8]'
                              }`}
                              title="人工核实确认"
                            >
                              <CheckCheck className="w-3 h-3" />
                            </button>
                            {(item.status === 'fail' || item.status === 'warning' || isFalsePositive) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSetDisposition(
                                    item.id,
                                    isFalsePositive ? 'pending' : 'false_positive',
                                  );
                                }}
                                className={`p-1 rounded-lg cursor-pointer ${
                                  isFalsePositive
                                    ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/50'
                                    : 'text-slate-400 hover:text-amber-600 hover:bg-[#F3F4F8]'
                                }`}
                                title={isFalsePositive ? '恢复计入统计' : '标为误报'}
                              >
                                <Ban className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => beginEdit(item, e)}
                              className="p-1 rounded-lg text-slate-400 hover:text-[#2D5BFF] hover:bg-[#F3F4F8] cursor-pointer"
                              title="编辑结论"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            {item.isManual && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (editingId === item.id) setEditingId(null);
                                  onDeleteCheck(item.id);
                                }}
                                className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                title="删除"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {isEditing && (
                        <div className="mt-2 space-y-1.5 text-[11px]" onClick={(e) => e.stopPropagation()}>
                          <div className="grid grid-cols-2 gap-1.5">
                            <select
                              value={editStatus}
                              onChange={(e) => setEditStatus(e.target.value as AuditStatus)}
                              className="px-2 py-1 border border-[#D1D7E4] dark:border-[#34415C] rounded-lg bg-white dark:bg-[#0C0F16] text-slate-900 dark:text-slate-100"
                            >
                              <option value="fail">红区·异常</option>
                              <option value="warning">需复核</option>
                              <option value="pass">绿区·通过</option>
                              <option value="na">不适用</option>
                            </select>

                            {editStatus !== 'pass' && editStatus !== 'na' && (
                              <select
                                value={editCategory}
                                onChange={(e) => setEditCategory(e.target.value as DefectCategory)}
                                className="px-2 py-1 border border-[#D1D7E4] dark:border-[#34415C] rounded-lg bg-white dark:bg-[#0C0F16] text-slate-900 dark:text-slate-100"
                              >
                                {DEFECT_CATEGORY_OPTIONS.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          <textarea
                            rows={2}
                            value={editSummary}
                            onChange={(e) => setEditSummary(e.target.value)}
                            placeholder="审图结论..."
                            className="w-full px-2 py-1 border border-[#D1D7E4] dark:border-[#34415C] rounded-lg bg-white dark:bg-[#0C0F16] text-slate-900 dark:text-slate-100"
                          />

                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingId(null);
                              }}
                              className="px-2 py-1 rounded-lg border border-[#E5E8F0] dark:border-[#252E42] text-slate-600 dark:text-slate-300 cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <X className="w-3 h-3" />
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={(e) => saveEdit(item.id, e)}
                              className="px-2.5 py-1 rounded-lg bg-[#2D5BFF] text-white font-semibold cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <Check className="w-3 h-3" />
                              保存
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        )}

        {inspectorTab === 'title_block' && (
          <div className="p-2.5 space-y-2 text-[12px]">
            <div className="rounded-xl border border-[#E5E8F0] dark:border-[#252E42] bg-white dark:bg-[#141822] p-2.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">零件类别</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {PART_CATEGORY_LABELS[report.resolvedCategory]}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">视图数</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {va.viewCount > 0 ? `${va.viewCount} 视图` : '手动模式'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">包络尺寸</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {envelopeSummary}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              {titleFields.map((field) => {
                const isBlank = !field.value || /^[-—–\s]+$/.test(field.value);
                const issue = fieldIssueMap.get(field.key);
                const isError = issue?.status === 'error' || issue?.status === 'missing';
                const isWarn = issue?.status === 'warning';

                return (
                  <div
                    key={field.key}
                    className={`px-2.5 py-2 rounded-xl border ${
                      isError
                        ? 'border-red-300 dark:border-red-900/70 bg-red-50/75 dark:bg-red-950/35'
                        : isWarn
                          ? 'border-amber-300 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30'
                          : 'border-[#E5E8F0] dark:border-[#252E42] bg-white dark:bg-[#141822]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11px] ${isError ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>
                        {field.label}
                      </span>
                      <span
                        className={`font-mono text-[12px] truncate ${
                          isError
                            ? 'text-red-700 dark:text-red-300 font-bold'
                            : isBlank
                              ? 'text-slate-400'
                              : 'text-slate-900 dark:text-slate-100 font-semibold'
                        }`}
                      >
                        {isBlank ? (isError ? '缺信息' : '—') : field.value}
                      </span>
                    </div>
                    {(isError || isWarn) && issue?.reason && (
                      <div className="mt-0.5 text-[10px] text-red-600 dark:text-red-400">{issue.reason}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {inspectorTab === 'sign_off' && (
          <div className="p-3 space-y-3 text-[12px]">
            <div className="flex items-center gap-2">
              <IconSignOffStamp className="w-5 h-5" />
              <span className="typo-h4 text-slate-800 dark:text-slate-200">人工最终复核签核</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'pending', label: '待签核', activeCls: 'bg-[#151821] text-white border-[#151821]' },
                  { id: 'approved', label: '人工通过', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                  { id: 'rework', label: '退回修改', activeCls: 'bg-amber-500 text-white border-amber-500' },
                  { id: 'rejected', label: '人工驳回', activeCls: 'bg-red-600 text-white border-red-600' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSignDecision(opt.id);
                    setSignSavedHint(false);
                  }}
                  className={`flat-btn py-2 px-2 text-[12px] font-semibold rounded-xl border cursor-pointer ${
                    signDecision === opt.id
                      ? opt.activeCls
                      : 'bg-white dark:bg-[#141822] text-slate-700 dark:text-slate-300 border-[#E5E8F0] dark:border-[#252E42]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block typo-h4 text-slate-600 dark:text-slate-300 mb-1">复核人</label>
              <input
                type="text"
                value={signReviewer}
                onChange={(e) => {
                  setSignReviewer(e.target.value);
                  setSignSavedHint(false);
                }}
                placeholder="例如：Jerry"
                className="w-full px-3 py-1.5 text-[12px] border border-[#E5E8F0] dark:border-[#34415C] rounded-xl bg-white dark:bg-[#141822] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#2D5BFF]"
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-600 dark:text-slate-300 mb-1">
                放行说明 / 复核备注
              </label>
              <textarea
                rows={3}
                value={signNote}
                onChange={(e) => {
                  setSignNote(e.target.value);
                  setSignSavedHint(false);
                }}
                placeholder="填写人工复核意见（随 CSV/JSON 报告导出）"
                className="w-full px-3 py-1.5 text-[12px] border border-[#E5E8F0] dark:border-[#34415C] rounded-xl bg-white dark:bg-[#141822] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#2D5BFF]"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                try {
                  if (signReviewer.trim()) {
                    localStorage.setItem('mech_audit_reviewer_name_v1', signReviewer.trim());
                  }
                } catch {
                  // ignore
                }
                onUpdateSignOff({
                  decision: signDecision,
                  reviewer: signReviewer.trim(),
                  note: signNote.trim(),
                  signedAt: signDecision === 'pending' ? null : new Date().toISOString(),
                });
                setSignSavedHint(true);
              }}
              className="flat-btn w-full py-2 px-3 text-[12px] font-semibold text-white bg-[#2D5BFF] hover:bg-[#1F46D6] rounded-xl cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{signSavedHint ? '已保存人工签核' : '保存签核结论'}</span>
            </button>
          </div>
        )}
      </div>
    </>,
    exportButtons,
  );
};
