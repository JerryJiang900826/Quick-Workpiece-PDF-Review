import React, { useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, Trash2, Check, X, Pencil } from 'lucide-react';
import {
  HardnessRequirementLocation,
  MaterialRule,
  SurfaceTreatmentMode,
} from '../shared/auditTypes';
import { DEFAULT_MATERIAL_RULES, normalizeMaterialRule } from '../shared/ruleEngine';

interface MaterialMatrixViewProps {
  materialRules: MaterialRule[];
  onChangeMaterialRules: (rules: MaterialRule[]) => void;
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

export const MaterialMatrixView: React.FC<MaterialMatrixViewProps> = ({
  materialRules,
  onChangeMaterialRules,
}) => {
  const [search, setSearch] = useState('');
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
    if (!q) return normalizedRules;
    return normalizedRules.filter(
      (r) =>
        r.materialCode.toLowerCase().includes(q) ||
        r.aliases.some((a) => a.toLowerCase().includes(q)) ||
        r.allowedSurfaceTreatments.some((s) => s.toLowerCase().includes(q)) ||
        HARDNESS_LABELS[r.hardnessLocation].toLowerCase().includes(q) ||
        SURFACE_MODE_LABELS[r.surfaceTreatmentMode || 'any'].toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q),
    );
  }, [normalizedRules, search]);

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
      setFormError('已选择「限定允许表面处理」，请至少填写一项允许的表面处理，或切换为「强制不可有表处 / 不限制」');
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
    'w-full px-3 py-2 border border-[#DCE1EC] dark:border-[#394156] rounded-xl bg-white dark:bg-[#171A21] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF] transition-colors';

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#DCE1EC] dark:border-[#2E3444]">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            材质、表面处理与硬度匹配规范
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            审图引擎在解析标题栏与图面注释后，将依据此规范表自动校验材质与表处/硬度要求是否匹配。修改后保存到服务器并立即生效，仅管理员可查看和修改。
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="m3-interactive inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl m3-elev-1 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>恢复默认规范</span>
          </button>
          <button
            type="button"
            onClick={startAdd}
            className="m3-interactive inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-xl m3-elev-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新增材质规范</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Inline Editor Panel (M3 Elevated Card) */}
      {(showAddForm || editingId) && (
        <div className="mt-6 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-2 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#EEF1F8] dark:border-[#2E3444]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? `编辑材质规范 · ${draft.materialCode}` : '新增材质工艺规范'}
            </h2>
            <button
              type="button"
              onClick={cancelEdit}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              aria-label="关闭表单"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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

            {/* Surface Treatment Mandatory Dropdown + Allowed List */}
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                    />
                    <span>允许表处栏不填或填写“无”</span>
                  </label>
                </>
              )}

              {draft.surfaceTreatmentMode === 'forbidden' && (
                <p className="mt-2 text-[11px] text-red-700 dark:text-red-400">
                  若标题栏填写了任何表面处理，审图将直接判定红区（材质表处配错）。
                </p>
              )}
            </div>

            {/* Hardness Mandatory Dropdown */}
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
            <p className="mt-3 text-xs text-red-700 dark:text-red-400 font-medium">{formError}</p>
          )}

          <div className="mt-4 pt-3 border-t border-[#EEF1F8] dark:border-[#2E3444] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelEdit}
              className="m3-interactive px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#171A21] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={saveDraft}
              className="m3-interactive inline-flex items-center gap-1 px-4 py-1.5 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-xl m3-elev-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>保存规范</span>
            </button>
          </div>
        </div>
      )}

      {/* Search Bar & Rule Count */}
      <div className="mt-6 flex items-center justify-between gap-4">
        <div className="relative w-full max-w-sm">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索材质牌号、别名或表面处理..."
            className="w-full pl-10 pr-3.5 py-2 text-xs bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-xl m3-elev-1 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF]"
          />
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
          共 {filteredRules.length} 条材质规范
        </span>
      </div>

      {/* Fixed-Column Aligned Engineering Spec Table (M3 Elevated Container) */}
      <div className="mt-4 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-1 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-left border-collapse min-w-[840px]">
            <colgroup>
              <col className="w-[14%]" />
              <col className="w-[20%]" />
              <col className="w-[18%]" />
              <col className="w-[17%]" />
              <col className="w-[23%]" />
              <col className="w-[8%]" />
            </colgroup>
            <thead>
              <tr className="bg-[#EEF1F8]/70 dark:bg-[#171A21] border-b border-[#DCE1EC] dark:border-[#2E3444] text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3.5 px-4 align-middle whitespace-nowrap">材质牌号</th>
                <th className="py-3.5 px-4 align-middle">识别别名</th>
                <th className="py-3.5 px-4 align-middle">表面处理要求</th>
                <th className="py-3.5 px-4 align-middle whitespace-nowrap">硬度要求</th>
                <th className="py-3.5 px-4 align-middle">规则说明</th>
                <th className="py-3.5 px-4 align-middle text-right whitespace-nowrap">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F8] dark:divide-[#2E3444]/80 text-xs">
              {filteredRules.map((rule) => {
                const surfMode =
                  rule.surfaceTreatmentMode ||
                  (rule.allowedSurfaceTreatments.length > 0 ? 'restricted' : 'any');

                const finishSummary =
                  surfMode === 'forbidden'
                    ? '强制不可有表处'
                    : surfMode === 'restricted' && rule.allowedSurfaceTreatments.length > 0
                      ? [
                          ...rule.allowedSurfaceTreatments,
                          ...(rule.allowBlankSurfaceTreatment ? ['不填 / 无'] : []),
                        ].join(' / ')
                      : rule.allowBlankSurfaceTreatment
                        ? '不限（可不填）'
                        : '不限（须填写）';

                const hardnessClass =
                  rule.hardnessLocation === 'forbidden'
                    ? 'text-red-700 dark:text-red-400 font-semibold'
                    : rule.hardnessLocation === 'none'
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-[#1A56DB] dark:text-[#82B1FF] font-semibold';

                return (
                  <tr
                    key={rule.id}
                    className="hover:bg-[#F4F6FB]/80 dark:hover:bg-[#262B38]/60 transition-colors"
                  >
                    <td className="py-3.5 px-4 align-top font-mono font-semibold text-slate-900 dark:text-slate-100 break-words">
                      {rule.materialCode}
                      {rule.pendingSetup && (
                        <span className="ml-2 align-middle inline-block rounded-full bg-[#FFE8CC] dark:bg-[#4A2E0B] px-2 py-0.5 font-sans text-[11px] font-bold text-[#8A4300] dark:text-[#FFC27A]">
                          待管理员设置
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top font-mono text-slate-500 dark:text-slate-400 break-words leading-relaxed">
                      {rule.aliases.join(' · ')}
                    </td>
                    <td
                      className={`py-3.5 px-4 align-top leading-relaxed break-words ${
                        surfMode === 'forbidden'
                          ? 'text-red-700 dark:text-red-400 font-semibold'
                          : 'text-slate-800 dark:text-slate-200 font-medium'
                      }`}
                    >
                      {finishSummary}
                    </td>
                    <td className="py-3.5 px-4 align-top leading-relaxed">
                      <span className={hardnessClass}>
                        {HARDNESS_LABELS[rule.hardnessLocation]}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 align-top text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                      {rule.notes}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(rule)}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#1A56DB] dark:hover:text-[#82B1FF] hover:bg-[#D8E5FF]/50 dark:hover:bg-[#1B386E]/60 rounded-lg transition-colors cursor-pointer"
                          title="编辑"
                          aria-label={`编辑 ${rule.materialCode}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(rule.id)}
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors cursor-pointer"
                          title="删除"
                          aria-label={`删除 ${rule.materialCode}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredRules.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    未找到匹配的材质规范，可清空搜索词或新增材质规范。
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
