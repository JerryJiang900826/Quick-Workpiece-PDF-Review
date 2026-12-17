import React, { useMemo, useState } from 'react';
import { Check, Lock, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { IconMaterialPalette } from './EngineeringIcons';
import {
  HardnessRequirementLocation,
  MaterialRule,
  SurfaceTreatmentMode,
} from '../shared/auditTypes';
import { DEFAULT_MATERIAL_RULES, normalizeMaterialRule } from '../shared/ruleEngine';

interface MaterialMatrixViewProps {
  materialRules: MaterialRule[];
  onChangeMaterialRules: (rules: MaterialRule[]) => void;
  canEdit: boolean;
  onRequestAdminUnlock: () => void;
}

const SURFACE_MODE_LABELS: Record<SurfaceTreatmentMode, string> = {
  restricted: '限定允许表面处理',
  forbidden: '强制不可有表处',
  any: '不限制表面处理',
};

const HARDNESS_LABELS: Record<HardnessRequirementLocation, string> = {
  none: '无强制要求',
  title_block: '强制必含硬度',
  drawing_notes: '图面注释强制必含硬度',
  forbidden: '强制不可有硬度',
};

interface DraftForm {
  materialCode: string;
  aliasesText: string;
  surfaceTreatmentMode: SurfaceTreatmentMode;
  surfacesText: string;
  allowBlankSurfaceTreatment: boolean;
  hardnessLocation: HardnessRequirementLocation;
  hardnessHint: string;
  notes: string;
}

const EMPTY_DRAFT: DraftForm = {
  materialCode: '',
  aliasesText: '',
  surfaceTreatmentMode: 'restricted',
  surfacesText: '',
  allowBlankSurfaceTreatment: false,
  hardnessLocation: 'none',
  hardnessHint: '',
  notes: '',
};

type SurfaceFilter = 'all' | SurfaceTreatmentMode;
type HardnessFilter = 'all' | 'required' | 'forbidden' | 'none';

export const MaterialMatrixView: React.FC<MaterialMatrixViewProps> = ({
  materialRules,
  onChangeMaterialRules,
  canEdit,
  onRequestAdminUnlock,
}) => {
  const [search, setSearch] = useState('');
  const [surfaceFilter, setSurfaceFilter] = useState<SurfaceFilter>('all');
  const [hardnessFilter, setHardnessFilter] = useState<HardnessFilter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [draft, setDraft] = useState<DraftForm>(EMPTY_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);

  const normalizedRules = useMemo(
    () => materialRules.map(normalizeMaterialRule),
    [materialRules],
  );

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedRules.filter((r) => {
      const surfMode =
        r.surfaceTreatmentMode || (r.allowedSurfaceTreatments.length > 0 ? 'restricted' : 'any');
      if (surfaceFilter !== 'all' && surfMode !== surfaceFilter) return false;
      if (hardnessFilter === 'required' && r.hardnessLocation !== 'title_block' && r.hardnessLocation !== 'drawing_notes') {
        return false;
      }
      if (hardnessFilter === 'forbidden' && r.hardnessLocation !== 'forbidden') return false;
      if (hardnessFilter === 'none' && r.hardnessLocation !== 'none') return false;

      if (!q) return true;
      return (
        r.materialCode.toLowerCase().includes(q) ||
        r.aliases.some((a) => a.toLowerCase().includes(q)) ||
        r.allowedSurfaceTreatments.some((s) => s.toLowerCase().includes(q)) ||
        HARDNESS_LABELS[r.hardnessLocation].toLowerCase().includes(q) ||
        SURFACE_MODE_LABELS[surfMode].toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
  }, [normalizedRules, search, surfaceFilter, hardnessFilter]);

  const startEdit = (rule: MaterialRule) => {
    const norm = normalizeMaterialRule(rule);
    setShowAddForm(false);
    setEditingId(norm.id);
    setFormError(null);
    setDraft({
      materialCode: norm.materialCode,
      aliasesText: norm.aliases.join('、'),
      surfaceTreatmentMode:
        norm.surfaceTreatmentMode ||
        (norm.allowedSurfaceTreatments.length > 0 ? 'restricted' : 'any'),
      surfacesText: norm.allowedSurfaceTreatments.join('、'),
      allowBlankSurfaceTreatment: norm.allowBlankSurfaceTreatment,
      hardnessLocation: norm.hardnessLocation,
      hardnessHint: norm.hardnessHint,
      notes: norm.notes,
    });
  };

  const startAdd = () => {
    setEditingId(null);
    setShowAddForm(true);
    setFormError(null);
    setDraft(EMPTY_DRAFT);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setShowAddForm(false);
    setFormError(null);
  };

  const parseList = (raw: string): string[] =>
    raw
      .split(/[,，、;；\/\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const buildDefaultNotes = (
    code: string,
    surfMode: SurfaceTreatmentMode,
    surfaces: string[],
    allowBlank: boolean,
    hardness: HardnessRequirementLocation,
  ): string => {
    const surfPart =
      surfMode === 'forbidden'
        ? '标题栏强制不可有表处'
        : surfMode === 'restricted' && surfaces.length > 0
          ? `仅允许${surfaces.join('、')}${allowBlank ? '或不填（无）' : ''}`
          : '表面处理不限';
    const hrcPart =
      hardness === 'title_block'
        ? '，强制必含硬度要求'
        : hardness === 'drawing_notes'
          ? '，图面注释强制必含硬度要求'
          : hardness === 'forbidden'
            ? '，且强制不可有硬度要求'
            : '';
    return `${code} ${surfPart}${hrcPart}`;
  };

  const saveDraft = () => {
    const code = draft.materialCode.trim();
    if (!code) {
      setFormError('请填写材质牌号（例如 AL7075、POM、SUS304/SUS316）');
      return;
    }

    const allowedSurfaceTreatments =
      draft.surfaceTreatmentMode === 'restricted' ? parseList(draft.surfacesText) : [];

    if (draft.surfaceTreatmentMode === 'restricted' && allowedSurfaceTreatments.length === 0) {
      setFormError(
        '已选择「限定允许表面处理」，请至少填写一项允许的表面处理，或切换为「强制不可有表处 / 不限制」',
      );
      return;
    }

    const aliases = parseList(draft.aliasesText);
    if (!aliases.some((a) => a.toUpperCase() === code.toUpperCase())) {
      aliases.unshift(code);
    }

    const nextRule = normalizeMaterialRule({
      id: editingId || `mat-custom-${Date.now()}`,
      materialCode: code,
      aliases,
      surfaceTreatmentMode: draft.surfaceTreatmentMode,
      allowedSurfaceTreatments,
      allowBlankSurfaceTreatment:
        draft.surfaceTreatmentMode === 'forbidden' ? true : draft.allowBlankSurfaceTreatment,
      hardnessLocation: draft.hardnessLocation,
      hardnessHint: draft.hardnessHint.trim() || HARDNESS_LABELS[draft.hardnessLocation],
      notes:
        draft.notes.trim() ||
        buildDefaultNotes(
          code,
          draft.surfaceTreatmentMode,
          allowedSurfaceTreatments,
          draft.allowBlankSurfaceTreatment,
          draft.hardnessLocation,
        ),
    });

    if (editingId) {
      onChangeMaterialRules(normalizedRules.map((r) => (r.id === editingId ? nextRule : r)));
    } else {
      onChangeMaterialRules([...normalizedRules, nextRule]);
    }
    cancelEdit();
  };

  const handleDelete = (id: string) => {
    onChangeMaterialRules(normalizedRules.filter((r) => r.id !== id));
    if (editingId === id) cancelEdit();
  };

  const handleResetDefaults = () => {
    onChangeMaterialRules(DEFAULT_MATERIAL_RULES);
    cancelEdit();
  };

  const inputClass =
    'w-full px-3 py-1.5 text-[13px] border border-[#E2E6EE] dark:border-[#354257] rounded-md bg-white dark:bg-[#0D1117] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] transition-colors';

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-6 space-y-5">
      {/* Page Header (Xiaomi HyperOS Rounded Contrast Banner) */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-white/95 dark:bg-[#141822]/95 border border-white dark:border-[#252E42]">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E4EAFF] dark:bg-[#2E1D12] border border-[#2D5BFF]/25 flex items-center justify-center shrink-0">
            <IconMaterialPalette className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="typo-h1 text-slate-900 dark:text-slate-100">材质工艺规范矩阵</h1>
              <span className="px-2 py-0.5 rounded-full bg-[#E4EAFF] dark:bg-[#2E1D12] text-[#2D5BFF] text-[11px] font-mono font-bold tabular-nums">
                {normalizedRules.length} 项材质
              </span>
            </div>
            <p className="mt-1 typo-body text-slate-500 dark:text-slate-400 max-w-2xl">
              自动核验标题栏材质、表面处理与硬度标注的一致性。修改后持久化至服务端规则库，并对已审图纸即时重算。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEdit ? (
            <>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="flat-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-slate-700 dark:text-slate-200 bg-[#F5F6FA] dark:bg-[#1B2130] border border-[#E5E8F0] dark:border-[#252E42] hover:bg-[#EBEDF3] rounded-xl whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>恢复默认</span>
              </button>
              <button
                type="button"
                onClick={startAdd}
                className="flat-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-[#2D5BFF] hover:bg-[#1F46D6] rounded-xl whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增材质规范</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRequestAdminUnlock}
              className="flat-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-[#151821] hover:bg-[#242A3B] dark:bg-[#2D5BFF] rounded-xl whitespace-nowrap cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-[#2D5BFF] dark:text-white" />
              <span>只读模式 · 解锁管理员</span>
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Inline Panel */}
      {canEdit && (showAddForm || editingId) && (
        <div className="bg-white dark:bg-[#141921] border border-[#2563EB]/50 rounded-md p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E6EE] dark:border-[#263040]">
            <h2 className="typo-h2 text-slate-900 dark:text-slate-100">
              {editingId ? `编辑材质规范 · ${draft.materialCode}` : '新增材质工艺规范'}
            </h2>
            <button
              type="button"
              onClick={cancelEdit}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
              aria-label="关闭表单"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-[12px]">
            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                材质牌号 *
              </label>
              <input
                type="text"
                value={draft.materialCode}
                onChange={(e) => setDraft({ ...draft, materialCode: e.target.value })}
                placeholder="例如：SUS304/SUS316、POM、AL7075"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                匹配别名（顿号、逗号或斜杠分隔）
              </label>
              <input
                type="text"
                value={draft.aliasesText}
                onChange={(e) => setDraft({ ...draft, aliasesText: e.target.value })}
                placeholder="例如：POM、塑钢、赛钢、DELRIN"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                表面处理强制要求
              </label>
              <select
                value={draft.surfaceTreatmentMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    surfaceTreatmentMode: e.target.value as SurfaceTreatmentMode,
                  })
                }
                className={inputClass}
              >
                <option value="restricted">限定允许表面处理（须匹配下方列表）</option>
                <option value="forbidden">标题栏强制不可有表处（须留空或填“无”）</option>
                <option value="any">不限制表面处理（任意或留空均可）</option>
              </select>

              {draft.surfaceTreatmentMode === 'restricted' && (
                <>
                  <input
                    type="text"
                    value={draft.surfacesText}
                    onChange={(e) => setDraft({ ...draft, surfacesText: e.target.value })}
                    placeholder="允许表处（顿号或斜杠分隔，如：拉丝、钝化）"
                    className={`mt-2 ${inputClass}`}
                  />
                  <label className="mt-2 inline-flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.allowBlankSurfaceTreatment}
                      onChange={(e) =>
                        setDraft({ ...draft, allowBlankSurfaceTreatment: e.target.checked })
                      }
                      className="rounded border-slate-300 dark:border-slate-600 text-[#2563EB]"
                    />
                    <span>允许表处栏不填或填写“无”</span>
                  </label>
                </>
              )}

              {draft.surfaceTreatmentMode === 'forbidden' && (
                <p className="mt-2 text-[11px] text-red-600 dark:text-red-400">
                  若标题栏填写了任何表面处理，审图将直接判定红区（材质表处配错）。
                </p>
              )}
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                硬度标注强制要求
              </label>
              <select
                value={draft.hardnessLocation}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    hardnessLocation: e.target.value as HardnessRequirementLocation,
                  })
                }
                className={inputClass}
              >
                <option value="none">无强制硬度要求</option>
                <option value="title_block">强制必含硬度（如 HRC58~62）</option>
                <option value="drawing_notes">图面注释强制必含硬度（如 邵氏90A）</option>
                <option value="forbidden">强制不可有硬度要求（标题栏与注释均不可标硬度）</option>
              </select>
              <input
                type="text"
                value={draft.hardnessHint}
                onChange={(e) => setDraft({ ...draft, hardnessHint: e.target.value })}
                placeholder="补充提示（可选）"
                className={`mt-2 ${inputClass}`}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                规范说明
              </label>
              <input
                type="text"
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="留空时自动根据上述下拉选项生成规范说明"
                className={inputClass}
              />
            </div>
          </div>

          {formError && (
            <p className="mt-3 text-[12px] text-red-600 dark:text-red-400 font-medium">{formError}</p>
          )}

          <div className="mt-4 pt-3 border-t border-[#E2E6EE] dark:border-[#263040] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelEdit}
              className="flat-btn px-3 py-1.5 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] rounded-md cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={saveDraft}
              className="flat-btn inline-flex items-center gap-1 px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>保存规范</span>
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索牌号、别名、表处或说明..."
              className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <select
            value={surfaceFilter}
            onChange={(e) => setSurfaceFilter(e.target.value as SurfaceFilter)}
            aria-label="按表面处理筛选"
            className="px-2.5 py-1.5 text-[12px] bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#2563EB]"
          >
            <option value="all">表处：全部</option>
            <option value="restricted">表处：限定白名单</option>
            <option value="forbidden">表处：强制不可有</option>
            <option value="any">表处：不限</option>
          </select>

          <select
            value={hardnessFilter}
            onChange={(e) => setHardnessFilter(e.target.value as HardnessFilter)}
            aria-label="按硬度要求筛选"
            className="px-2.5 py-1.5 text-[12px] bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#2563EB]"
          >
            <option value="all">硬度：全部</option>
            <option value="required">硬度：强制必含</option>
            <option value="forbidden">硬度：强制不可有</option>
            <option value="none">硬度：无强制要求</option>
          </select>
        </div>

        <span className="text-[12px] text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
          显示 {filteredRules.length} / {normalizedRules.length}
        </span>
      </div>

      {/* Xiaomi-style Rounded Engineering Spec Table */}
      <div className="bg-white/95 dark:bg-[#141822]/95 border border-white dark:border-[#252E42] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-left border-collapse min-w-[880px]">
            <colgroup>
              <col className="w-[13%]" />
              <col className="w-[23%]" />
              <col className="w-[20%]" />
              <col className="w-[15%]" />
              <col className="w-[21%]" />
              <col className="w-[8%]" />
            </colgroup>
            <thead>
              <tr className="bg-[#F7F8FA] dark:bg-[#1B222D]/70 border-b border-[#E2E6EE] dark:border-[#263040] typo-h4 text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-4 align-middle whitespace-nowrap">材质牌号</th>
                <th className="py-2.5 px-4 align-middle">识别别名</th>
                <th className="py-2.5 px-4 align-middle">表面处理要求</th>
                <th className="py-2.5 px-4 align-middle whitespace-nowrap">硬度要求</th>
                <th className="py-2.5 px-4 align-middle">规则说明</th>
                <th className="py-2.5 px-4 align-middle text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6EE] dark:divide-[#263040] text-[12px]">
              {filteredRules.map((rule) => {
                const surfMode =
                  rule.surfaceTreatmentMode ||
                  (rule.allowedSurfaceTreatments.length > 0 ? 'restricted' : 'any');

                const visibleAliases = rule.aliases.slice(0, 4);
                const hiddenAliasesCount = Math.max(0, rule.aliases.length - visibleAliases.length);

                return (
                  <tr
                    key={rule.id}
                    className="hover:bg-[#F7F8FA] dark:hover:bg-[#1B222D]/50 transition-colors"
                  >
                    <td className="py-3 px-4 align-top font-mono font-bold text-[13px] text-slate-900 dark:text-slate-100 break-words">
                      {rule.materialCode}
                      {rule.pendingSetup && (
                        <span className="ml-2 align-middle inline-block rounded-full bg-[#FFE8CC] dark:bg-[#4A2E0B] px-2 py-0.5 font-sans text-[11px] font-bold text-[#8A4300] dark:text-[#FFC27A]">
                          待管理员设置
                        </span>
                      )}
                    </td>

                    {/* Compact Tag Aliases */}
                    <td className="py-3 px-4 align-top" title={rule.aliases.join(' · ')}>
                      <div className="flex flex-wrap gap-1">
                        {visibleAliases.map((alias) => (
                          <span
                            key={alias}
                            className="px-1.5 py-0.5 rounded bg-[#F1F3F7] dark:bg-[#1B222D] border border-[#E2E6EE] dark:border-[#263040] font-mono text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            {alias}
                          </span>
                        ))}
                        {hiddenAliasesCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-white dark:bg-[#141921] border border-dashed border-[#CBD2DF] dark:border-[#354257] font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            +{hiddenAliasesCount}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Surface Treatment Semantic Badge / Chips */}
                    <td className="py-3 px-4 align-top">
                      {surfMode === 'forbidden' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-[11px] font-semibold text-red-700 dark:text-red-300">
                          强制不可有表处
                        </span>
                      ) : surfMode === 'restricted' && rule.allowedSurfaceTreatments.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {rule.allowedSurfaceTreatments.map((s) => (
                            <span
                              key={s}
                              className="px-1.5 py-0.5 rounded border border-[#CBD2DF] dark:border-[#354257] bg-white dark:bg-[#1B222D] text-[11px] font-medium text-slate-800 dark:text-slate-200"
                            >
                              {s}
                            </span>
                          ))}
                          {rule.allowBlankSurfaceTreatment && (
                            <span className="px-1.5 py-0.5 rounded border border-dashed border-[#CBD2DF] dark:border-[#354257] text-[11px] text-slate-500 dark:text-slate-400">
                              可不填/无
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {rule.allowBlankSurfaceTreatment ? '不限（可留空）' : '不限（须填写）'}
                        </span>
                      )}
                    </td>

                    {/* Hardness Semantic Badge */}
                    <td className="py-3 px-4 align-top">
                      {rule.hardnessLocation === 'forbidden' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-[11px] font-semibold text-red-700 dark:text-red-300">
                          强制不可有硬度
                        </span>
                      ) : rule.hardnessLocation === 'none' ? (
                        <span className="text-slate-500 dark:text-slate-400">无强制要求</span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded border border-[#BFDBFE] dark:border-[#2563EB]/50 bg-[#EFF4FF] dark:bg-[#17253D] text-[11px] font-semibold text-[#1E40AF] dark:text-[#93C5FD]">
                          {HARDNESS_LABELS[rule.hardnessLocation]}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                      {rule.notes}
                    </td>

                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      {canEdit ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(rule)}
                            className="flat-btn p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-[#EFF4FF] dark:hover:bg-[#17253D] rounded cursor-pointer"
                            title="编辑"
                            aria-label={`编辑 ${rule.materialCode}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(rule.id)}
                            className="flat-btn p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                            title="删除"
                            aria-label={`删除 ${rule.materialCode}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">只读</span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredRules.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    未找到匹配的材质规范，请调整筛选条件或新增材质。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
