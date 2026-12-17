import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronUp,
  Clock,
  LayoutGrid,
  Loader2,
  Play,
  Plus,
  CheckCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { AuditReport, PART_CATEGORY_LABELS, PartCategory } from '../shared/auditTypes';

export const MAX_QUEUE = 9;

export interface QueueItem {
  id: string;
  fileName: string;
  requestedCategory: PartCategory;
  report: AuditReport | null;
  error: string | null;
  thumbnail?: string;
}

interface DrawingQueueTrayProps {
  items: QueueItem[];
  selectedId: string;
  checkedIds: string[];
  auditingIds: Record<string, boolean>;
  isRunning: boolean;
  runProgress: { done: number; total: number } | null;
  isDragOver: boolean;
  onSelect: (id: string) => void;
  onToggleCheck: (id: string) => void;
  onToggleAll: () => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onUpload: () => void;
  onStart: () => void;
  /** 收起队列（腾出更多看图空间） */
  onCollapse?: () => void;
  onDragOver: (e: React.DragEvent<HTMLElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLElement>) => void;
}

type Tone = 'fail' | 'warn' | 'pass' | 'wait' | 'error' | 'busy';

function toneOf(item: QueueItem, busy: boolean): Tone {
  if (busy) return 'busy';
  if (item.error) return 'error';
  if (!item.report) return 'wait';
  if (item.report.overallStatus === 'fail') return 'fail';
  if (item.report.overallStatus === 'warning') return 'warn';
  return 'pass';
}

const TONE_STYLE: Record<Tone, { dot: string; label: string }> = {
  fail: { dot: 'bg-[#D92D36] text-white', label: '红区' },
  warn: { dot: 'bg-[#FF8A00] text-[#0B1220]', label: '需复核' },
  pass: { dot: 'bg-[#12B76A] text-[#0B1220]', label: '通过' },
  wait: { dot: 'bg-[#DCE2F0] text-[#0B1220]', label: '待审' },
  error: { dot: 'bg-[#D92D36] text-white', label: '审核失败' },
  busy: { dot: 'bg-[#2D5BFF] text-white', label: '审核中' },
};

function ToneIcon({ tone }: { tone: Tone }) {
  const cls = 'w-4 h-4';
  switch (tone) {
    case 'busy':
      return <Loader2 className={`${cls} animate-spin`} />;
    case 'pass':
      return <CheckCircle2 className={cls} />;
    case 'warn':
      return <AlertTriangle className={cls} />;
    case 'fail':
    case 'error':
      return <XCircle className={cls} />;
    default:
      return <Clock className={cls} />;
  }
}

export const DrawingQueueTray: React.FC<DrawingQueueTrayProps> = ({
  items,
  selectedId,
  checkedIds,
  auditingIds,
  isRunning,
  runProgress,
  isDragOver,
  onSelect,
  onToggleCheck,
  onToggleAll,
  onRemove,
  onClearAll,
  onUpload,
  onStart,
  onCollapse,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const tones = items.map((it) => toneOf(it, Boolean(auditingIds[it.id])));
  const count = (t: Tone) => tones.filter((x) => x === t).length;
  const legend: Array<{ tone: Tone; label: string; n: number; bar: string }> = [
    { tone: 'pass', label: '通过', n: count('pass'), bar: 'bg-[#12B76A]' },
    { tone: 'fail', label: '红', n: count('fail') + count('error'), bar: 'bg-[#D92D36]' },
    { tone: 'warn', label: '黄', n: count('warn'), bar: 'bg-[#FF8A00]' },
    { tone: 'wait', label: '待审', n: count('wait') + count('busy'), bar: 'bg-[#DCE2F0] dark:bg-[#3A4663]' },
  ];

  const emptySlots = Math.max(0, MAX_QUEUE - items.length - (items.length < MAX_QUEUE ? 1 : 0));
  const allChecked = items.length > 0 && checkedIds.length === items.length;
  const startDisabled = checkedIds.length === 0 || isRunning;

  return (
    <section
      aria-label="审图队列"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[28px] bg-white dark:bg-[#171C28] px-4 py-3.5 transition-shadow ${
        isDragOver ? 'ring-4 ring-[#2D5BFF]/40' : ''
      }`}
    >
      {/* 左：计数与进度 */}
      <div className="basis-[300px] shrink-0 flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <span className="w-9 h-9 rounded-xl bg-[#E4EAFF] dark:bg-[#1B2A5C] text-[#2D5BFF] dark:text-[#A8C0FF] flex items-center justify-center shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </span>
          <h2 className="flex-1 min-w-0 text-lg leading-6 font-bold whitespace-nowrap">审图队列</h2>
          <span className="rounded-full bg-[#0B1220] dark:bg-[#FFD21F] text-white dark:text-[#0B1220] px-2.5 text-sm leading-[22px] font-bold tabular-nums">
            {items.length} / {MAX_QUEUE}
          </span>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="收起队列"
              title="收起队列（放大看图）"
              className="w-[38px] h-[38px] rounded-xl bg-[#EEF1F8] dark:bg-[#232A3B] text-[#0B1220] dark:text-slate-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAll}
            disabled={items.length === 0}
            aria-label={allChecked ? '取消全选' : '全选'}
            title={allChecked ? '取消全选' : '全选'}
            className="w-[38px] h-[38px] rounded-xl bg-[#EEF1F8] dark:bg-[#232A3B] text-[#0B1220] dark:text-slate-100 flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <CheckCheck className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onClearAll}
            disabled={items.length === 0 || isRunning}
            aria-label="清空队列"
            title="清空队列"
            className="w-[38px] h-[38px] rounded-xl bg-[#EEF1F8] dark:bg-[#232A3B] text-[#0B1220] dark:text-slate-100 hover:text-[#D92D36] flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-[3px] h-2.5 rounded-full overflow-hidden bg-[#EEF1F8] dark:bg-[#232A3B]">
            {legend.map((g) =>
              g.n > 0 ? <span key={g.tone} className={g.bar} style={{ flex: `${g.n} 1 0` }} /> : null,
            )}
          </div>
          <div className="flex flex-wrap gap-x-2.5 text-xs leading-[18px] font-semibold text-slate-600 dark:text-slate-300">
            {legend.map((g) => (
              <span key={g.tone} className="inline-flex items-center gap-1">
                <span className={`w-[9px] h-[9px] rounded-full ${g.bar}`} />
                {g.label} {g.n}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 中：9 格横排，空间不够时横向滚动，不占用页面高度 */}
      <div
        role="group"
        aria-label={`审图队列图纸，最多 ${MAX_QUEUE} 张`}
        className="flex-1 basis-[640px] min-w-0 grid grid-flow-col auto-cols-[minmax(76px,1fr)] gap-2 overflow-x-auto px-1 pt-1 pb-1.5"
      >
        {items.map((item, i) => {
          const tone = tones[i];
          const style = TONE_STYLE[tone];
          const selected = item.id === selectedId;
          const checked = checkedIds.includes(item.id);
          const typeLabel = PART_CATEGORY_LABELS[item.report ? item.report.resolvedCategory : item.requestedCategory];
          return (
            <div
              key={item.id}
              className={`group relative aspect-[3/4] rounded-[18px] bg-[#F0F3FA] dark:bg-[#232A3B] overflow-hidden border-2 ${
                selected ? 'border-[#2D5BFF] shadow-[0_0_0_3px_rgba(45,91,255,0.22)]' : 'border-transparent'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-pressed={selected}
                aria-label={`${item.fileName}，${typeLabel}，${style.label}`}
                className="absolute inset-0 w-full h-full flex flex-col text-left cursor-pointer hover:bg-[#2D5BFF]/5"
              >
                <span className="flex-1 min-h-0 px-2.5 pt-6 flex">
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt=""
                      draggable={false}
                      className="w-full h-full object-contain bg-white rounded-[3px] border border-[#B5BFD6]"
                    />
                  ) : (
                    <span className="w-full h-full bg-white rounded-[3px] border border-[#B5BFD6]" />
                  )}
                </span>
                <span
                  className="block px-2 pt-1 pb-2 text-xs leading-4 font-bold truncate text-[#0B1220] dark:text-slate-100"
                  title={item.fileName}
                >
                  {item.fileName}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onToggleCheck(item.id)}
                aria-pressed={checked}
                aria-label={`${checked ? '取消选择 ' : '选择 '}${item.fileName}`}
                className="absolute top-0.5 left-0.5 w-[34px] h-[34px] flex items-center justify-center cursor-pointer"
              >
                {checked ? (
                  <CheckCircle2 className="w-[26px] h-[26px] text-white fill-[#2D5BFF]" />
                ) : (
                  <span className="w-[22px] h-[22px] rounded-full border-2 border-[#7F8CA8] bg-white" />
                )}
              </button>

              <span
                className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center ${style.dot}`}
                title={style.label}
                aria-hidden="true"
              >
                <ToneIcon tone={tone} />
              </span>

              <button
                type="button"
                onClick={() => onRemove(item.id)}
                disabled={Boolean(auditingIds[item.id])}
                aria-label={`移除 ${item.fileName}`}
                title="移除此图纸"
                className="absolute bottom-6 right-1 w-7 h-7 rounded-full bg-[#0B1220]/80 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:hidden cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}

        {items.length < MAX_QUEUE && (
          <button
            type="button"
            onClick={onUpload}
            aria-label="上传 PDF 图纸"
            className="aspect-[3/4] rounded-[18px] border-2 border-dashed border-[#2D5BFF] bg-[#EEF2FF] dark:bg-[#1B2A5C]/50 text-[#1F46D6] dark:text-[#A8C0FF] hover:bg-[#DFE6FF] dark:hover:bg-[#1B2A5C] flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <Upload className="w-9 h-9" />
            <span className="text-[13px] leading-[18px] font-bold">上传 PDF</span>
          </button>
        )}

        {Array.from({ length: emptySlots }).map((_, i) => (
          <div
            key={`slot-${i}`}
            aria-hidden="true"
            className="aspect-[3/4] rounded-[18px] border-2 border-dashed border-[#D8DEEB] dark:border-[#394156] text-[#C3CBDC] dark:text-[#4A5570] flex items-center justify-center"
          >
            <Plus className="w-6 h-6" />
          </div>
        ))}
      </div>

      {/* 右：开始审核（全局唯一的审核入口） */}
      <button
        type="button"
        onClick={onStart}
        disabled={startDisabled}
        aria-label="开始审核"
        className="basis-[224px] shrink-0 flex items-center gap-3 rounded-[22px] bg-[#FFD21F] hover:bg-[#F5C400] disabled:bg-[#E9E3C7] dark:disabled:bg-[#3A3A2A] text-[#0B1220] disabled:text-[#0B1220]/55 py-2.5 pl-2.5 pr-4 text-left cursor-pointer disabled:cursor-not-allowed transition-colors"
      >
        <span className="w-14 h-14 rounded-[18px] bg-[#0B1220] text-[#FFD21F] flex items-center justify-center shrink-0">
          {isRunning ? <Loader2 className="w-8 h-8 animate-spin" /> : <Play className="w-8 h-8 fill-current" />}
        </span>
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="text-xl leading-[26px] font-bold whitespace-nowrap">
            {isRunning ? '审核中…' : '开始审核'}
          </span>
          <span className="text-xs leading-[18px] font-semibold whitespace-nowrap tabular-nums">
            {isRunning && runProgress
              ? `已完成 ${runProgress.done} / ${runProgress.total} 张`
              : `已选 ${checkedIds.length} 张 · 最多 ${MAX_QUEUE} 张`}
          </span>
        </span>
      </button>
    </section>
  );
};
