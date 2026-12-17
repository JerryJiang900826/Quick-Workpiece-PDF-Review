import React, { useState } from 'react';
import { Check, Copy, Lock, Pencil, Plus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import { IconRuleGears } from './EngineeringIcons';
import {
  CoreModuleConfig,
  CustomAuditRule,
  PART_CATEGORY_LABELS,
  ResolvedPartCategory,
} from '../shared/auditTypes';
import { DEFAULT_CORE_MODULE_CONFIGS } from '../shared/ruleEngine';

interface ExtensionRulesViewProps {
  coreModuleConfigs: CoreModuleConfig[];
  onChangeCoreModuleConfigs: (configs: CoreModuleConfig[]) => void;
  customRules: CustomAuditRule[];
  onChangeCustomRules: (rules: CustomAuditRule[]) => void;
  canEdit: boolean;
  onRequestAdminUnlock: () => void;
}

const ALL_RESOLVED_CATS: ResolvedPartCategory[] = ['lathe', 'cnc', 'sheet_metal'];

const PLUGIN_INTERFACE_SNIPPET = `// 1. 服务端热插拔审图规则插件契约 (src/shared/auditTypes.ts)
export interface AuditRulePlugin {
  id: string;
  ruleCode: string; // 如 "EXT-05"
  name: string;
  category: 'title_block' | 'material_finish' | 'views_envelope' | 'sheet_metal' | 'dowel_pin' | 'notes' | 'dimensions' | 'extension';
  evaluate: (context: AuditPluginContext) => AuditCheckItem;
}

// 2. 外部 PDM / PLM / ERP 系统调用自动审图接口示例
POST /api/audit
Content-Type: application/json
{
  "fileName": "DEMO-PART-001.pdf",
  "pdfBase64": "<BASE64_PDF_BYTES>",
  "partCategory": "auto", // "auto" | "lathe" | "cnc" | "sheet_metal"
  "coreModuleConfigs": [ /* 核心模块开关、适用零件、严重等级与补充条件 */ ],
  "materialRules": [ /* 企业自定义材质表处规范 */ ],
  "customRules": [
    {
      "id": "ext-gdt-datum",
      "code": "EXT-05",
      "name": "形位公差基准核验",
      "promptInstruction": "检查存在垂直度/平行度标注时是否标明了对应基准符号 A/B/C。",
      "applicableCategories": ["cnc", "lathe"],
      "severity": "warning",
      "enabled": true
    }
  ]
}`;

export const ExtensionRulesView: React.FC<ExtensionRulesViewProps> = ({
  coreModuleConfigs,
  onChangeCoreModuleConfigs,
  customRules,
  onChangeCustomRules,
  canEdit,
  onRequestAdminUnlock,
}) => {
  const [editingCoreId, setEditingCoreId] = useState<string | null>(null);
  const [coreDraft, setCoreDraft] = useState<CoreModuleConfig | null>(null);
  const [coreFormError, setCoreFormError] = useState<string | null>(null);

  const [showNewForm, setShowNewForm] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [promptInstruction, setPromptInstruction] = useState('');
  const [severity, setSeverity] = useState<'fail' | 'warning'>('warning');
  const [categories, setCategories] = useState<ResolvedPartCategory[]>([
    'lathe',
    'cnc',
    'sheet_metal',
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [liveSchema, setLiveSchema] = useState<string | null>(null);
  const [loadingSchema, setLoadingSchema] = useState(false);

  const toggleCoreModule = (id: string) => {
    onChangeCoreModuleConfigs(
      coreModuleConfigs.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)),
    );
  };

  const startEditCore = (mod: CoreModuleConfig) => {
    setShowNewForm(false);
    setEditingCustomId(null);
    setEditingCoreId(mod.id);
    setCoreDraft({
      ...mod,
      applicableCategories: [...mod.applicableCategories],
    });
    setCoreFormError(null);
  };

  const cancelEditCore = () => {
    setEditingCoreId(null);
    setCoreDraft(null);
    setCoreFormError(null);
  };

  const toggleCoreDraftCategory = (cat: ResolvedPartCategory) => {
    if (!coreDraft) return;
    const next = coreDraft.applicableCategories.includes(cat)
      ? coreDraft.applicableCategories.filter((c) => c !== cat)
      : [...coreDraft.applicableCategories, cat];
    setCoreDraft({ ...coreDraft, applicableCategories: next });
  };

  const saveCoreDraft = () => {
    if (!coreDraft || !editingCoreId) return;
    if (!coreDraft.name.trim()) {
      setCoreFormError('请填写核心审图模块名称。');
      return;
    }
    if (coreDraft.applicableCategories.length === 0) {
      setCoreFormError('请至少选择一种适用零件类型。');
      return;
    }
    const updated: CoreModuleConfig = {
      ...coreDraft,
      name: coreDraft.name.trim(),
      description: coreDraft.description.trim() || coreDraft.name.trim(),
      customGuidance: coreDraft.customGuidance.trim(),
    };
    onChangeCoreModuleConfigs(
      coreModuleConfigs.map((m) => (m.id === editingCoreId ? updated : m)),
    );
    cancelEditCore();
  };

  const resetCoreModules = () => {
    onChangeCoreModuleConfigs(
      DEFAULT_CORE_MODULE_CONFIGS.map((m) => ({
        ...m,
        applicableCategories: [...m.applicableCategories],
      })),
    );
    cancelEditCore();
  };

  const toggleRule = (id: string) => {
    onChangeCustomRules(
      customRules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    );
  };

  const deleteRule = (id: string) => {
    onChangeCustomRules(customRules.filter((r) => r.id !== id));
    if (editingCustomId === id) {
      setEditingCustomId(null);
      setShowNewForm(false);
    }
  };

  const toggleCategory = (cat: ResolvedPartCategory) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const startNewCustomRule = () => {
    cancelEditCore();
    setEditingCustomId(null);
    setCode('');
    setName('');
    setDescription('');
    setPromptInstruction('');
    setSeverity('warning');
    setCategories(['lathe', 'cnc', 'sheet_metal']);
    setFormError(null);
    setShowNewForm(true);
  };

  const startEditCustomRule = (rule: CustomAuditRule) => {
    cancelEditCore();
    setEditingCustomId(rule.id);
    setCode(rule.code);
    setName(rule.name);
    setDescription(rule.description);
    setPromptInstruction(rule.promptInstruction);
    setSeverity(rule.severity);
    setCategories([...rule.applicableCategories]);
    setFormError(null);
    setShowNewForm(true);
  };

  const handleSaveCustomRule = () => {
    if (!name.trim() || !promptInstruction.trim()) {
      setFormError('请填写规则名称及具体的图面核验指令。');
      return;
    }
    if (categories.length === 0) {
      setFormError('请至少选择一种适用零件类型。');
      return;
    }
    const nextCode = code.trim() || `EXT-${String(customRules.length + 1).padStart(2, '0')}`;
    if (editingCustomId) {
      onChangeCustomRules(
        customRules.map((r) =>
          r.id === editingCustomId
            ? {
                ...r,
                code: nextCode,
                name: name.trim(),
                description: description.trim() || promptInstruction.trim(),
                promptInstruction: promptInstruction.trim(),
                applicableCategories: categories,
                severity,
              }
            : r,
        ),
      );
    } else {
      const newRule: CustomAuditRule = {
        id: `ext-user-${Date.now()}`,
        code: nextCode,
        name: name.trim(),
        description: description.trim() || promptInstruction.trim(),
        promptInstruction: promptInstruction.trim(),
        applicableCategories: categories,
        severity,
        enabled: true,
        isBuiltInExtension: false,
      };
      onChangeCustomRules([...customRules, newRule]);
    }
    setShowNewForm(false);
    setEditingCustomId(null);
    setCode('');
    setName('');
    setDescription('');
    setPromptInstruction('');
    setFormError(null);
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(PLUGIN_INTERFACE_SNIPPET);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleFetchSchema = async () => {
    setLoadingSchema(true);
    try {
      const res = await fetch('/api/rules/schema');
      const data = await res.json();
      setLiveSchema(JSON.stringify(data, null, 2));
    } catch {
      setLiveSchema('{"error": "无法获取 /api/rules/schema 响应"}');
    } finally {
      setLoadingSchema(false);
    }
  };

  const inputClass =
    'w-full px-3 py-1.5 text-[13px] border border-[#E2E6EE] dark:border-[#354257] rounded-md bg-white dark:bg-[#0D1117] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#2563EB] dark:focus:border-[#60A5FA] transition-colors';

  return (
    <div className="max-w-[1240px] mx-auto px-6 py-6 space-y-6">
      {/* Page Header (Xiaomi HyperOS Rounded Contrast Banner) */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-white/95 dark:bg-[#141822]/95 border border-white dark:border-[#252E42]">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E4EAFF] dark:bg-[#2E1D12] border border-[#2D5BFF]/25 flex items-center justify-center shrink-0">
            <IconRuleGears className="w-6 h-6" />
          </div>
          <div>
            <h1 className="typo-h1 text-slate-900 dark:text-slate-100">
              审图核心模块与扩展规则接口
            </h1>
            <p className="mt-1 typo-body text-slate-500 dark:text-slate-400 max-w-3xl">
              核心审图模块（R1–R7）与可插拔扩展规则均持久化保存在服务端并自动记录快照，支持管理员动态启停、自定义条件及 REST API 外部集成。
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEdit ? (
            <>
              <button
                type="button"
                onClick={resetCoreModules}
                className="flat-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-semibold text-slate-700 dark:text-slate-200 bg-[#F5F6FA] dark:bg-[#1B2130] border border-[#E5E8F0] dark:border-[#252E42] hover:bg-[#EBEDF3] rounded-xl whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>恢复默认核心模块</span>
              </button>
              <button
                type="button"
                onClick={startNewCustomRule}
                className="flat-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-[#2D5BFF] hover:bg-[#1F46D6] rounded-xl whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新建扩展规则</span>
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

      {/* Inline Editor for Core Audit Module */}
      {canEdit && editingCoreId && coreDraft && (
        <div className="bg-white dark:bg-[#141921] border border-[#2563EB]/50 rounded-md p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E6EE] dark:border-[#263040]">
            <h2 className="typo-h2 text-slate-900 dark:text-slate-100">
              编辑核心审图模块 · {coreDraft.ruleCode} {coreDraft.name}
            </h2>
            <button
              type="button"
              onClick={cancelEditCore}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
              aria-label="关闭表单"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-[12px]">
            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                规则编号
              </label>
              <input
                type="text"
                value={coreDraft.ruleCode}
                disabled
                className={`${inputClass} font-mono opacity-65 cursor-not-allowed`}
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                模块名称 *
              </label>
              <input
                type="text"
                value={coreDraft.name}
                onChange={(e) => setCoreDraft({ ...coreDraft, name: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                异常判定等级
              </label>
              <select
                value={coreDraft.severity}
                onChange={(e) =>
                  setCoreDraft({ ...coreDraft, severity: e.target.value as 'fail' | 'warning' })
                }
                className={inputClass}
              >
                <option value="fail">红区·异常（阻断放行）</option>
                <option value="warning">需复核（工艺提醒）</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                适用零件类型 *
              </label>
              <div className="flex flex-wrap items-center gap-5">
                {ALL_RESOLVED_CATS.map((cat) => (
                  <label
                    key={cat}
                    className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={coreDraft.applicableCategories.includes(cat)}
                      onChange={() => toggleCoreDraftCategory(cat)}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#2563EB]"
                    />
                    <span>{PART_CATEGORY_LABELS[cat]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                模块规范说明
              </label>
              <input
                type="text"
                value={coreDraft.description}
                onChange={(e) => setCoreDraft({ ...coreDraft, description: e.target.value })}
                placeholder="描述该核心审图模块的检查范围与判定标准"
                className={inputClass}
              />
            </div>

            <div className="md:col-span-3">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                自定义补充审图条件（可选，自动注入 AI 审图管线）
              </label>
              <textarea
                rows={3}
                value={coreDraft.customGuidance}
                onChange={(e) => setCoreDraft({ ...coreDraft, customGuidance: e.target.value })}
                placeholder="例如：若某类特殊图框/特征有额外放宽或收紧条件，可直接写在此处..."
                className={inputClass}
              />
            </div>
          </div>

          {coreFormError && (
            <p className="mt-3 text-[12px] text-red-600 dark:text-red-400 font-medium">
              {coreFormError}
            </p>
          )}

          <div className="mt-4 pt-3 border-t border-[#E2E6EE] dark:border-[#263040] flex justify-end gap-2">
            <button
              type="button"
              onClick={cancelEditCore}
              className="flat-btn px-3 py-1.5 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] rounded-md cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={saveCoreDraft}
              className="flat-btn inline-flex items-center gap-1 px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>保存核心模块</span>
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Custom Extension Rule Form */}
      {canEdit && showNewForm && (
        <div className="bg-white dark:bg-[#141921] border border-[#2563EB]/50 rounded-md p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E6EE] dark:border-[#263040]">
            <h2 className="typo-h2 text-slate-900 dark:text-slate-100">
              {editingCustomId ? `编辑扩展审图规则 · ${code}` : '注册新的可扩展审图规则'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowNewForm(false);
                setEditingCustomId(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded cursor-pointer"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-[12px]">
            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                规则编号
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={`EXT-${String(customRules.length + 1).padStart(2, '0')}`}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                规则名称 *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：形位公差基准核验"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                未通过严重等级
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'fail' | 'warning')}
                className={inputClass}
              >
                <option value="fail">红区·不合格（阻断放行）</option>
                <option value="warning">需复核（工艺提示）</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                适用零件类型 *
              </label>
              <div className="flex flex-wrap items-center gap-5">
                {ALL_RESOLVED_CATS.map((cat) => (
                  <label
                    key={cat}
                    className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={categories.includes(cat)}
                      onChange={() => toggleCategory(cat)}
                      className="rounded border-slate-300 dark:border-slate-600 text-[#2563EB]"
                    />
                    <span>{PART_CATEGORY_LABELS[cat]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                简要说明
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="说明该规则检查的工程规范背景"
                className={inputClass}
              />
            </div>

            <div className="md:col-span-3">
              <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                图面核验逻辑与判定指令 *
              </label>
              <textarea
                rows={3}
                value={promptInstruction}
                onChange={(e) => setPromptInstruction(e.target.value)}
                placeholder="明确描述模型需要检查图面上的哪些特征、标注或文字，以及通过/不合格的判定条件..."
                className={inputClass}
              />
            </div>
          </div>

          {formError && (
            <p className="mt-3 text-[12px] text-red-600 dark:text-red-400 font-medium">{formError}</p>
          )}

          <div className="mt-4 pt-3 border-t border-[#E2E6EE] dark:border-[#263040] flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowNewForm(false);
                setEditingCustomId(null);
              }}
              className="flat-btn px-3 py-1.5 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] rounded-md cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSaveCustomRule}
              className="flat-btn px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md cursor-pointer"
            >
              {editingCustomId ? '保存规则修改' : '添加并启用规则'}
            </button>
          </div>
        </div>
      )}

      {/* Two-Column Core Modules & Pluggable Extension Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Core Audit Modules */}
        <section className="lg:col-span-6 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="typo-h2 text-slate-900 dark:text-slate-100">
              内置核心审图模块（R1–R7）
            </h2>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              已启用 {coreModuleConfigs.filter((m) => m.enabled).length}/{coreModuleConfigs.length}
            </span>
          </div>
          <div className="bg-white/95 dark:bg-[#141822]/95 border border-white dark:border-[#252E42] rounded-2xl divide-y divide-[#E5E8F0] dark:divide-[#252E42] overflow-hidden">
            {coreModuleConfigs.map((mod) => (
              <div
                key={mod.id}
                className={`px-4 py-3 flex items-start justify-between gap-3 transition-colors hover:bg-[#F7F8FA] dark:hover:bg-[#1B222D]/40 ${
                  mod.enabled ? '' : 'opacity-55'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="px-1.5 py-0.5 rounded bg-[#EFF4FF] dark:bg-[#17253D] font-mono font-bold text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                      {mod.ruleCode}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {mod.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        mod.severity === 'fail'
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
                      }`}
                    >
                      {mod.severity === 'fail' ? '红区阻断' : '需复核'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {mod.description}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>适用：{mod.applicableCategories.map((c) => PART_CATEGORY_LABELS[c]).join(' / ')}</span>
                  </div>
                  {mod.customGuidance && (
                    <p className="mt-1.5 px-2 py-1 rounded bg-[#EFF4FF]/70 dark:bg-[#17253D]/60 border border-[#BFDBFE] dark:border-[#2563EB]/40 text-[11px] text-[#1E40AF] dark:text-[#93C5FD] leading-relaxed">
                      补充条件：{mod.customGuidance}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => startEditCore(mod)}
                      className="flat-btn p-1.5 text-slate-500 hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-[#EFF4FF] dark:hover:bg-[#17253D] rounded cursor-pointer"
                      title="自定义修改此核心模块"
                      aria-label={`编辑 ${mod.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mod.enabled}
                    disabled={!canEdit}
                    onClick={() => canEdit && toggleCoreModule(mod.id)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
                    } ${
                      mod.enabled
                        ? 'bg-[#2D5BFF] border-transparent'
                        : 'bg-[#E5E8F0] dark:bg-[#252E42] border-[#D1D7E4] dark:border-[#34415C]'
                    }`}
                    title={canEdit ? (mod.enabled ? '暂停此模块' : '启用此模块') : '管理员解锁后可切换'}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        mod.enabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Pluggable Extension Rules */}
        <section className="lg:col-span-6 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="typo-h2 text-slate-900 dark:text-slate-100">可插拔扩展审图规则</h2>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              已启用 {customRules.filter((r) => r.enabled).length}/{customRules.length}
            </span>
          </div>
          <div className="bg-white/95 dark:bg-[#141822]/95 border border-white dark:border-[#252E42] rounded-2xl divide-y divide-[#E5E8F0] dark:divide-[#252E42] overflow-hidden">
            {customRules.map((rule) => (
              <div
                key={rule.id}
                className={`px-4 py-3 flex items-start justify-between gap-4 transition-colors hover:bg-[#F7F8FA] dark:hover:bg-[#1B222D]/40 ${
                  rule.enabled ? '' : 'opacity-60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className="px-1.5 py-0.5 rounded bg-[#F1F3F7] dark:bg-[#1B222D] border border-[#E2E6EE] dark:border-[#263040] font-mono font-semibold text-[11px] text-slate-600 dark:text-slate-300">
                      {rule.code}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {rule.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        rule.severity === 'fail'
                          ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
                      }`}
                    >
                      {rule.severity === 'fail' ? '红区阻断' : '需复核'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {rule.description}
                  </p>
                  <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    适用：{rule.applicableCategories.map((c) => PART_CATEGORY_LABELS[c]).join(' / ')}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => startEditCustomRule(rule)}
                      className="flat-btn p-1.5 text-slate-500 hover:text-[#2563EB] dark:hover:text-[#60A5FA] hover:bg-[#EFF4FF] dark:hover:bg-[#17253D] rounded cursor-pointer"
                      title="编辑扩展规则"
                      aria-label={`编辑 ${rule.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rule.enabled}
                    disabled={!canEdit}
                    onClick={() => canEdit && toggleRule(rule.id)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
                    } ${
                      rule.enabled
                        ? 'bg-[#2D5BFF] border-transparent'
                        : 'bg-[#E5E8F0] dark:bg-[#252E42] border-[#D1D7E4] dark:border-[#34415C]'
                    }`}
                    title={canEdit ? (rule.enabled ? '禁用此规则' : '启用此规则') : '管理员解锁后可切换'}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                        rule.enabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                  {canEdit && !rule.isBuiltInExtension && (
                    <button
                      type="button"
                      onClick={() => deleteRule(rule.id)}
                      className="flat-btn p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                      aria-label={`删除 ${rule.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Developer Integration Contract & Live Schema Inspector */}
      <section className="space-y-3 pt-4 border-t border-[#E2E6EE] dark:border-[#263040]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="typo-h2 text-slate-900 dark:text-slate-100">
              外部系统集成与插件接口契约
            </h2>
            <p className="typo-caption text-slate-500 dark:text-slate-400 mt-0.5">
              通过标准 REST API 对接企业 PDM / PLM / ERP 系统，或在服务端注册新的 AuditRulePlugin 插件。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFetchSchema}
              disabled={loadingSchema}
              className="flat-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] rounded-md cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSchema ? 'animate-spin' : ''}`} />
              <span>调试 GET /api/rules/schema</span>
            </button>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="flat-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] hover:bg-[#F1F3F7] dark:hover:bg-[#1B222D] rounded-md cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? '已复制' : '复制接口示例'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <pre className="bg-[#0D1117] text-slate-200 border border-[#263040] rounded-md p-4 text-[12px] font-mono leading-relaxed overflow-x-auto">
            <code>{PLUGIN_INTERFACE_SNIPPET}</code>
          </pre>

          <div className="bg-white dark:bg-[#141921] border border-[#E2E6EE] dark:border-[#263040] rounded-md flex flex-col overflow-hidden">
            <div className="px-4 py-2 border-b border-[#E2E6EE] dark:border-[#263040] bg-[#F7F8FA] dark:bg-[#1B222D]/70 flex items-center justify-between text-[12px]">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                GET /api/rules/schema 实时响应
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                JSON Schema
              </span>
            </div>
            {liveSchema ? (
              <pre className="p-4 text-[11px] font-mono text-slate-700 dark:text-slate-200 overflow-auto max-h-[340px] leading-relaxed">
                <code>{liveSchema}</code>
              </pre>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center typo-caption text-slate-500 dark:text-slate-400">
                点击右上角「调试 GET /api/rules/schema」可实时拉取服务端注册的核心插件、默认材质矩阵与接口定义。
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
