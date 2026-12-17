import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Check, Loader2, X } from 'lucide-react';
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
import { MdiIcon } from './MdiIcon';
import { numberChecks, sortChecksByStatus } from '../utils/checkNumbering';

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
  const [exportOpen, setExportOpen] = useState(false);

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

  const sortedChecks = useMemo<AuditCheckItem[]>(() => {
    if (!report) return [];
    const list =
      filter === 'all' ? [...report.checks] : report.checks.filter((c) => c.status === filter);
    return sortChecksByStatus(list);
  }, [report, filter]);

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


  const TONE_NUM: Record<AuditStatus, string> = {
    fail: 'bg-[#D92D36] text-white',
    warning: 'bg-[#FF8A00] text-[#0B1220]',
    pass: 'bg-[#12B76A] text-[#0B1220]',
    na: 'bg-[#DCE2F0] text-[#0B1220]',
  };
  const TONE_CHIP: Record<AuditStatus, string> = {
    fail: 'bg-[#FFE1E3] text-[#A8111B]',
    warning: 'bg-[#FFE8CC] text-[#8A4300]',
    pass: 'bg-[#D6F5E5] text-[#09643A]',
    na: 'bg-[#E8ECF5] text-[#3F4A60]',
  };
  const CHIP = 'inline-block px-[9px] rounded-full text-[12px] leading-5 font-bold whitespace-nowrap';
  const ICON_BTN =
    'w-11 h-11 rounded-[14px] flex items-center justify-center cursor-pointer disabled:opacity-40';
  const SEG_TAB =
    'flex items-center gap-1.5 px-3 py-[7px] rounded-xl text-[13px] leading-5 font-semibold whitespace-nowrap cursor-pointer transition-colors';

  /** 底部结论抽屉外壳：压在图纸舞台下沿，顶部有拖动条样式的把手 */
  const renderPanelShell = (body: React.ReactNode, header?: React.ReactNode) => (
    <section
      aria-label="审图结论"
      className="relative z-10 -mt-[30px] shrink-0 flex flex-col min-h-0 h-[clamp(240px,34vh,340px)] rounded-[30px] bg-white dark:bg-[#171C28] shadow-[0_-12px_32px_rgba(11,18,32,0.22)] px-[18px] pt-2.5 pb-4"
    >
      <div aria-hidden="true" className="w-11 h-[5px] rounded-full bg-[#C5CDDF] dark:bg-[#394156] mx-auto mb-3 shrink-0" />
      {header ?? (
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="shrink-0 w-11 h-11 rounded-[15px] bg-[#E4EAFF] text-[#2D5BFF] flex items-center justify-center">
            <MdiIcon name="clipList" size={26} />
          </span>
          <h2 className="m-0 text-[18px] leading-6 font-bold text-[#0B1220] dark:text-slate-100">审图结论</h2>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-auto mt-3 flex flex-col gap-1">{body}</div>
    </section>
  );

  const bigMessage = (
    icon: 'play' | 'history' | 'alertCircle',
    iconCls: string,
    bg: string,
    title: string,
    text: React.ReactNode,
    extra?: React.ReactNode,
  ) => (
    <div className={`flex-1 flex items-center justify-center gap-3.5 rounded-[20px] p-4 ${bg}`}>
      <span className={`w-14 h-14 rounded-[19px] flex items-center justify-center shrink-0 ${iconCls}`}>
        <MdiIcon name={icon} size={34} />
      </span>
      <div className="min-w-0">
        <div className="text-[16px] leading-6 font-bold text-[#0B1220] dark:text-slate-100">{title}</div>
        <div className="text-[13px] leading-5 text-[#3F4A60] dark:text-slate-300 break-words">{text}</div>
        {extra}
      </div>
    </div>
  );

  // State 1: Auditing
  if (isAuditing) {
    return renderPanelShell(
      <div className="flex-1 flex items-center justify-center gap-3.5 rounded-[20px] bg-[#EEF2FF] dark:bg-[#1B2A5C]/50 p-4">
        <span className="w-14 h-14 rounded-[19px] bg-[#2D5BFF] text-white flex items-center justify-center shrink-0">
          <Loader2 className="w-8 h-8 animate-spin" />
        </span>
        <div>
          <div className="text-[16px] leading-6 font-bold text-[#0B1220] dark:text-slate-100">AI 审图进行中</div>
          <div className="text-[13px] leading-5 text-[#3F4A60] dark:text-slate-300">
            {progressMessage || '正在解析矢量文字、孔中心线与标题栏规范...'}
          </div>
        </div>
      </div>,
    );
  }

  // State 2: Error
  if (auditError) {
    return renderPanelShell(
      bigMessage(
        'alertCircle',
        'bg-[#D92D36] text-white',
        'bg-[#FFE9EA] dark:bg-[#3A1A1D]',
        '自动审图异常',
        auditError,
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={onRunAudit}
            className="h-10 px-4 rounded-[14px] bg-[#0B1220] text-white text-[14px] font-bold cursor-pointer"
          >
            重试审核
          </button>
          <button
            type="button"
            onClick={onStartManualReview}
            className="h-10 px-4 rounded-[14px] border-[1.5px] border-[#C5CDDF] bg-white text-[#0B1220] text-[14px] font-bold cursor-pointer"
          >
            转手审
          </button>
        </div>,
      ),
    );
  }

  // State 3: Standby
  if (!report) {
    return renderPanelShell(
      hasActiveDrawing
        ? bigMessage(
            'play',
            'bg-[#FFD21F] text-[#0B1220]',
            'bg-[#F0F3FA] dark:bg-[#232A3B]',
            '尚未审核',
            '勾选图纸后点上方黄色「开始审核」；也可在图纸顶栏点「手审」。',
          )
        : bigMessage(
            'history',
            'bg-[#DCE2F0] text-[#0B1220]',
            'bg-[#F0F3FA] dark:bg-[#232A3B]',
            '尚未加载图纸',
            '请从上方队列上传工程图 PDF，审图完成后结论会显示在这里。',
          ),
    );
  }

  // State 4: Report available
  const tb = report.extraction.titleBlock;
  const env = report.extraction.envelopeDimensions;
  const va = report.extraction.viewsAnalysis;
  const checkNumbers = numberChecks(report.checks);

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

  const signed = report.manualSignOff && report.manualSignOff.decision !== 'pending' ? report.manualSignOff : null;

  const header = (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 shrink-0">
      <div className="flex items-center gap-2.5">
        <span className="shrink-0 w-11 h-11 rounded-[15px] bg-[#E4EAFF] text-[#2D5BFF] flex items-center justify-center">
          <MdiIcon name="clipList" size={26} />
        </span>
        <h2 className="m-0 text-[18px] leading-6 font-bold text-[#0B1220] dark:text-slate-100">审图结论</h2>
        {report.durationMs ? (
          <span className="px-2 rounded-full bg-[#EEF1F8] dark:bg-[#232A3B] text-[12px] leading-5 font-bold text-[#566074] dark:text-slate-400">
            {report.cached ? '缓存' : `${(report.durationMs / 1000).toFixed(1)}s`}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="按结果筛选">
        {(
          [
            { id: 'fail' as const, label: '红', count: report.failCount, icon: 'alertCircle' as const, cls: 'bg-[#D92D36] text-white' },
            { id: 'warning' as const, label: '黄', count: report.warningCount, icon: 'alert' as const, cls: 'bg-[#FF8A00] text-[#0B1220]' },
            { id: 'pass' as const, label: '绿', count: report.passCount, icon: 'checkCircle' as const, cls: 'bg-[#12B76A] text-[#0B1220]' },
          ]
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={inspectorTab === 'conclusions' && filter === m.id}
            title={`只看${m.label}区（再点一次取消）`}
            onClick={() => {
              setInspectorTab('conclusions');
              setFilter((prev) => (prev === m.id ? 'all' : m.id));
            }}
            className={`inline-flex items-center gap-[5px] pl-2 pr-3 py-1 rounded-full text-[13px] leading-5 font-bold cursor-pointer ${m.cls} ${
              inspectorTab === 'conclusions' && filter === m.id
                ? 'ring-2 ring-offset-2 ring-[#0B1220] dark:ring-white dark:ring-offset-[#171C28]'
                : ''
            }`}
          >
            <MdiIcon name={m.icon} size={18} />
            {m.label} {m.count}
          </button>
        ))}
      </div>

      <div className="flex gap-1 p-1 rounded-2xl bg-[#EEF1F8] dark:bg-[#232A3B]" role="tablist" aria-label="面板内容">
        {(
          [
            { id: 'conclusions', label: `结论 ${report.checks.length}`, icon: 'clipList', alert: false },
            {
              id: 'title_block',
              label: titleBlockErrorCount > 0 ? `标题栏 ${titleBlockErrorCount}` : '标题栏',
              icon: 'textBox',
              alert: titleBlockErrorCount > 0,
            },
            { id: 'sign_off', label: '人工签核', icon: 'decagram', alert: false },
          ] as Array<{ id: InspectorTab; label: string; icon: 'clipList' | 'textBox' | 'decagram'; alert: boolean }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={inspectorTab === tab.id}
            onClick={() => setInspectorTab(tab.id)}
            className={`${SEG_TAB} ${
              inspectorTab === tab.id
                ? 'bg-[#0B1220] text-white dark:bg-[#2D5BFF]'
                : tab.alert
                  ? 'text-[#A8111B] hover:bg-[#E1E6F2] dark:hover:bg-[#2E3650]'
                  : 'text-[#3F4A60] dark:text-slate-300 hover:bg-[#E1E6F2] dark:hover:bg-[#2E3650]'
            }`}
          >
            <MdiIcon name={tab.icon} size={20} />
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1" />

      {activeCheckId && (
        <button
          type="button"
          onClick={() => onSelectCheckId(null)}
          className="text-[13px] font-bold text-[#1F46D6] hover:underline cursor-pointer"
        >
          取消聚焦
        </button>
      )}

      <button
        type="button"
        onClick={() => setInspectorTab('sign_off')}
        title={signed ? `${SIGN_OFF_LABELS[signed.decision]}${signed.reviewer ? ' · ' + signed.reviewer : ''}（点击修改）` : '填写人工复核结论'}
        className="flex items-center gap-2 h-11 pl-3.5 pr-[18px] rounded-[14px] bg-[#0B1220] hover:bg-[#1E2B47] text-white text-[14px] leading-5 font-bold whitespace-nowrap cursor-pointer"
      >
        <span className="text-[#FFD21F]">
          <MdiIcon name="decagram" size={24} />
        </span>
        {signed ? SIGN_OFF_LABELS[signed.decision] : '复核确认'}
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setExportOpen((v) => !v)}
          aria-expanded={exportOpen}
          className="flex items-center gap-2 h-11 pl-3 pr-4 rounded-[14px] border-[1.5px] border-[#C5CDDF] dark:border-[#394156] bg-white dark:bg-transparent hover:bg-[#F0F3FA] dark:hover:bg-[#232A3B] text-[#0B1220] dark:text-slate-100 text-[14px] leading-5 font-bold whitespace-nowrap cursor-pointer"
        >
          <MdiIcon name="export" size={24} />
          导出
        </button>
        {exportOpen && (
          <div className="absolute right-0 bottom-[calc(100%+6px)] z-20 w-40 rounded-2xl bg-white dark:bg-[#232A3B] shadow-[0_8px_24px_rgba(11,18,32,0.22)] border border-[#E1E6F2] dark:border-[#394156] p-1.5">
            <button
              type="button"
              onClick={() => {
                downloadAuditReportCsv(report);
                setExportOpen(false);
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-semibold hover:bg-[#F0F3FA] dark:hover:bg-[#2E3650] cursor-pointer"
            >
              导出 CSV 报告
            </button>
            <button
              type="button"
              onClick={() => {
                downloadAuditReportJson(report);
                setExportOpen(false);
              }}
              className="w-full text-left px-3 py-2 rounded-xl text-[14px] font-semibold hover:bg-[#F0F3FA] dark:hover:bg-[#2E3650] cursor-pointer"
            >
              导出 JSON 数据
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const INPUT =
    'w-full px-3.5 py-2 text-[14px] rounded-[14px] border-[1.5px] border-[#C5CDDF] dark:border-[#394156] bg-white dark:bg-[#0F1420] text-[#0B1220] dark:text-slate-100 focus:outline-none focus:border-[#2D5BFF]';

  return renderPanelShell(
    <>
      {inspectorTab === 'conclusions' &&
        (sortedChecks.length === 0 ? (
          <div className="flex-1 flex items-center justify-center rounded-[20px] bg-[#F0F3FA] dark:bg-[#232A3B] text-[14px] text-[#566074] dark:text-slate-400">
            当前筛选无记录
          </div>
        ) : (
          <ol className="m-0 p-0 list-none flex flex-col gap-1">
            {sortedChecks.map((item) => {
              const num = checkNumbers.get(item.id) ?? 0;
              const isSelected = activeCheckId === item.id;
              const isEditing = editingId === item.id;
              const isFalsePositive = item.reviewDisposition === 'false_positive';
              const isVerified = item.reviewDisposition === 'verified';
              const tone: AuditStatus = isFalsePositive ? 'na' : item.status;
              const catText =
                item.defectCategory && item.status !== 'pass' ? item.defectCategory : STATUS_LABELS[item.status];

              return (
                <li
                  key={item.id}
                  onClick={() => !isEditing && onSelectCheckId(isSelected ? null : item.id)}
                  className={`shrink-0 rounded-[18px] p-2.5 ${isFalsePositive ? 'opacity-60' : ''} ${
                    isSelected || isEditing
                      ? 'bg-[#EEF2FF] dark:bg-[#1B2A5C]/60 shadow-[inset_0_0_0_2px_#2D5BFF]'
                      : 'hover:bg-[#F5F7FC] dark:hover:bg-[#232A3B]'
                  } ${isEditing ? '' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex-1 min-w-0 flex items-start gap-3">
                      <span
                        className={`shrink-0 w-[34px] h-[34px] rounded-full flex items-center justify-center text-[16px] leading-5 font-bold tabular-nums ${TONE_NUM[tone]}`}
                      >
                        {num}
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className={`${CHIP} ${TONE_CHIP[tone]}`}>{catText}</span>
                          <span className={`${CHIP} ${item.isManual ? 'bg-[#E4EAFF] text-[#1F46D6]' : 'bg-[#E8ECF5] text-[#3F4A60]'}`}>
                            {item.isManual ? '手动' : '自动'}
                          </span>
                          <span className="font-mono text-[12px] leading-5 font-bold text-[#566074] dark:text-slate-400">
                            {item.ruleCode}
                          </span>
                          {isVerified && <span className={`${CHIP} bg-[#D6F5E5] text-[#09643A]`}>已核实</span>}
                          {isFalsePositive && <span className={`${CHIP} bg-[#E8ECF5] text-[#3F4A60]`}>已标误报</span>}
                        </span>
                        {!isEditing && (
                          <span
                            className={`text-[14px] leading-[22px] break-words ${
                              isFalsePositive ? 'line-through text-[#566074]' : 'text-[#0B1220] dark:text-slate-100'
                            }`}
                          >
                            <b className="font-bold">{item.title}</b>
                            {item.summary ? `：${item.summary}` : ''}
                          </span>
                        )}
                      </span>
                    </div>

                    {isSelected && !isEditing && (
                      <div className="shrink-0 flex gap-2" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onSetDisposition(item.id, isVerified ? 'pending' : 'verified')}
                          aria-label="人工核实确认"
                          title={isVerified ? '取消核实' : '人工核实确认'}
                          className={`${ICON_BTN} ${isVerified ? 'bg-[#D6F5E5] text-[#09643A]' : 'bg-[#EEF1F8] dark:bg-[#232A3B] text-[#3F4A60] dark:text-slate-300'}`}
                        >
                          <MdiIcon name="checkCircle" size={24} />
                        </button>
                        {(item.status === 'fail' || item.status === 'warning' || isFalsePositive) && (
                          <button
                            type="button"
                            onClick={() => onSetDisposition(item.id, isFalsePositive ? 'pending' : 'false_positive')}
                            aria-label={isFalsePositive ? '恢复计入统计' : '标为误报'}
                            title={isFalsePositive ? '恢复计入统计' : '标为误报'}
                            className={`${ICON_BTN} ${isFalsePositive ? 'bg-[#FFE8CC] text-[#8A4300]' : 'bg-[#EEF1F8] dark:bg-[#232A3B] text-[#3F4A60] dark:text-slate-300'}`}
                          >
                            <Ban className="w-6 h-6" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => beginEdit(item, e)}
                          aria-label={`编辑第 ${num} 条`}
                          title="编辑"
                          className={`${ICON_BTN} bg-[#E4EAFF] text-[#1F46D6]`}
                        >
                          <MdiIcon name="pencil" size={24} />
                        </button>
                        {item.isManual && (
                          <button
                            type="button"
                            onClick={() => {
                              if (editingId === item.id) setEditingId(null);
                              onDeleteCheck(item.id);
                            }}
                            aria-label={`删除第 ${num} 条`}
                            title="删除"
                            className={`${ICON_BTN} bg-[#FFE1E3] text-[#A8111B]`}
                          >
                            <MdiIcon name="trash" size={24} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div className="mt-2.5 ml-[46px] space-y-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as AuditStatus)}
                          className={`${INPUT} !w-auto`}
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
                            className={`${INPUT} !w-auto`}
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
                        className={INPUT}
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(null);
                          }}
                          className="h-10 px-4 rounded-[14px] border-[1.5px] border-[#C5CDDF] dark:border-[#394156] text-[14px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={(e) => saveEdit(item.id, e)}
                          className="h-10 px-4 rounded-[14px] bg-[#0B1220] text-white text-[14px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                          保存
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        ))}

      {inspectorTab === 'title_block' && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2 content-start">
          {[
            { label: '零件类别', value: PART_CATEGORY_LABELS[report.resolvedCategory] },
            { label: '视图数', value: va.viewCount > 0 ? `${va.viewCount} 视图` : '手动模式' },
            { label: '包络尺寸', value: envelopeSummary },
          ].map((f) => (
            <div key={f.label} className="rounded-2xl bg-[#F0F3FA] dark:bg-[#232A3B] px-3.5 py-2.5">
              <div className="text-[12px] leading-[18px] font-semibold text-[#566074] dark:text-slate-400">{f.label}</div>
              <div className="text-[15px] leading-[22px] font-bold text-[#0B1220] dark:text-slate-100">{f.value}</div>
            </div>
          ))}
          {titleFields.map((field) => {
            const isBlank = !field.value || /^[-—–\s]+$/.test(field.value);
            const issue = fieldIssueMap.get(field.key);
            const isError = issue?.status === 'error' || issue?.status === 'missing';
            const isWarn = issue?.status === 'warning';
            return (
              <div
                key={field.key}
                className={`rounded-2xl px-3.5 py-2.5 ${
                  isError ? 'bg-[#FFE9EA] dark:bg-[#3A1A1D]' : 'bg-[#F0F3FA] dark:bg-[#232A3B]'
                }`}
              >
                <div className="text-[12px] leading-[18px] font-semibold text-[#566074] dark:text-slate-400">{field.label}</div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-[22px] font-bold text-[#0B1220] dark:text-slate-100">
                  {isBlank ? (isError ? '缺信息' : '—') : field.value}
                  {(isError || isWarn) && (
                    <span className={`${CHIP} ${isError ? TONE_CHIP.fail : TONE_CHIP.warning}`}>
                      {issue?.reason || (isError ? '需处理' : '需复核')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {inspectorTab === 'sign_off' && (
        <div className="grid gap-3 md:grid-cols-2 content-start">
          <div className="space-y-2.5">
            <div className="text-[13px] font-bold text-[#566074] dark:text-slate-400">人工最终复核结论</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'pending', label: '待签核', on: 'bg-[#0B1220] text-white' },
                  { id: 'approved', label: '人工通过', on: 'bg-[#12B76A] text-[#0B1220]' },
                  { id: 'rework', label: '退回修改', on: 'bg-[#FF8A00] text-[#0B1220]' },
                  { id: 'rejected', label: '人工驳回', on: 'bg-[#D92D36] text-white' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={signDecision === opt.id}
                  onClick={() => {
                    setSignDecision(opt.id);
                    setSignSavedHint(false);
                  }}
                  className={`h-11 rounded-[14px] text-[14px] font-bold cursor-pointer ${
                    signDecision === opt.id ? opt.on : 'bg-[#EEF1F8] dark:bg-[#232A3B] text-[#3F4A60] dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={signReviewer}
              onChange={(e) => {
                setSignReviewer(e.target.value);
                setSignSavedHint(false);
              }}
              placeholder="复核人，例如：Jerry"
              aria-label="复核人"
              className={INPUT}
            />
          </div>
          <div className="space-y-2.5">
            <textarea
              rows={3}
              value={signNote}
              onChange={(e) => {
                setSignNote(e.target.value);
                setSignSavedHint(false);
              }}
              placeholder="放行说明 / 复核备注（随 CSV/JSON 报告导出）"
              aria-label="放行说明"
              className={INPUT}
            />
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
              className="w-full h-11 rounded-[14px] bg-[#0B1220] hover:bg-[#1E2B47] text-white text-[14px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="text-[#FFD21F]">
                <MdiIcon name="decagram" size={22} />
              </span>
              {signSavedHint ? '已保存人工签核' : '保存签核结论'}
            </button>
          </div>
        </div>
      )}
    </>,
    header,
  );
};
