import React, { useState } from 'react';
import { Check, Copy, Pencil, Plus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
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
  "coreModuleConfigs": [ /* 可自定义各核心审图模块开关、适用零件、严重等级与补充规则 */ ],
  "materialRules": [ /* 可注入企业自定义材质表处规范 */ ],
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
}) => {
  // Core module inline editor state
  const [editingCoreId, setEditingCoreId] = useState<string | null>(null);
  const [coreDraft, setCoreDraft] = useState<CoreModuleConfig | null>(null);
  const [coreFormError, setCoreFormError] = useState<string | null>(null);

  // Custom extension rule create/edit state
  const [showNewForm, setShowNewForm] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [promptInstruction, setPromptInstruction] = useState('');
  const [severity, setSeverity] = useState<'fail' | 'warning'>('warning');
  const [categories, setCategories] = useState<ResolvedPartCategory[]>(['lathe', 'cnc', 'sheet_metal']);
  const [formError, setFormError] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [liveSchema, setLiveSchema] = useState<string | null>(null);
  const [loadingSchema, setLoadingSchema] = useState(false);

  // --- Core Module Handlers ---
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

  // --- Custom Extension Rule Handlers ---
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
      // Ignore clipboard failures in restricted iframes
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
    'w-full px-3 py-2 border border-[#DCE1EC] dark:border-[#394156] rounded-xl bg-white dark:bg-[#171A21] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#1A56DB] dark:focus:border-[#82B1FF] transition-colors';

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#DCE1EC] dark:border-[#2E3444]">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            审图核心模块与扩展规则接口
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            内置核心审图模块与可插拔扩展规则均支持自定义修改、启停及即时生效（本地保存）；当前开放自由配置，后期需求稳定后可切换为仅授权管理员修改。
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={resetCoreModules}
            className="m3-interactive inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl m3-elev-1 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>恢复默认核心模块</span>
          </button>
          <button
            type="button"
            onClick={startNewCustomRule}
            className="m3-interactive inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-xl m3-elev-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建自定义审图规则</span>
          </button>
        </div>
      </div>

      {/* Inline Editor for Core Audit Module (matches MaterialMatrixView UX) */}
      {editingCoreId && coreDraft && (
        <div className="bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-2 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#EEF1F8] dark:border-[#2E3444]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              编辑内置核心审图模块 · {coreDraft.ruleCode} {coreDraft.name}
            </h2>
            <button
              type="button"
              onClick={cancelEditCore}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              aria-label="关闭表单"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                规则编号
              </label>
              <input
                type="text"
                value={coreDraft.ruleCode}
                disabled
                className={`${inputClass} font-mono opacity-70 cursor-not-allowed`}
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                    />
                    <span>{PART_CATEGORY_LABELS[cat]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                自定义补充审图条件（可选，自动注入 AI 审图规则）
              </label>
              <textarea
                rows={3}
                value={coreDraft.customGuidance}
                onChange={(e) => setCoreDraft({ ...coreDraft, customGuidance: e.target.value })}
                placeholder="例如：若某类特殊图框/特征有额外放宽或收紧条件，可直接写在此处，下一次审图自动生效..."
                className={inputClass}
              />
            </div>
          </div>

          {coreFormError && (
            <p className="mt-3 text-xs text-red-700 dark:text-red-400 font-medium">
              {coreFormError}
            </p>
          )}

          <div className="mt-4 pt-3 border-t border-[#EEF1F8] dark:border-[#2E3444] flex justify-end gap-2">
            <button
              type="button"
              onClick={cancelEditCore}
              className="m3-interactive px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#171A21] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={saveCoreDraft}
              className="m3-interactive inline-flex items-center gap-1 px-4 py-1.5 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-xl m3-elev-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>保存核心模块</span>
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Custom Extension Rule Form */}
      {showNewForm && (
        <div className="bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-2 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#EEF1F8] dark:border-[#2E3444]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingCustomId ? `编辑扩展审图规则 · ${code}` : '注册新的可扩展审图规则'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowNewForm(false);
                setEditingCustomId(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                未通过严重等级
              </label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'fail' | 'warning')}
                className={inputClass}
              >
                <option value="fail">不合格（阻断放行）</option>
                <option value="warning">需复核（工艺提示）</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                适用零件类型 *
              </label>
              <div className="flex flex-wrap items-center gap-4">
                {ALL_RESOLVED_CATS.map((cat) => (
                  <label
                    key={cat}
                    className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={categories.includes(cat)}
                      onChange={() => toggleCategory(cat)}
                      className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                    />
                    <span>{PART_CATEGORY_LABELS[cat]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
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
            <p className="mt-3 text-xs text-red-700 dark:text-red-400 font-medium">{formError}</p>
          )}

          <div className="mt-4 pt-3 border-t border-[#EEF1F8] dark:border-[#2E3444] flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowNewForm(false);
                setEditingCustomId(null);
              }}
              className="m3-interactive px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#171A21] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSaveCustomRule}
              className="m3-interactive px-4 py-1.5 text-xs font-medium text-white bg-[#1A56DB] hover:bg-[#1648B8] dark:bg-[#3B76F6] dark:hover:bg-[#5085F8] rounded-xl m3-elev-1 cursor-pointer"
            >
              {editingCustomId ? '保存规则修改' : '添加并启用规则'}
            </button>
          </div>
        </div>
      )}

      {/* Editable Core Audit Modules + Pluggable Extension Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Editable Core Modules */}
        <section className="lg:col-span-6 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              内置核心审图模块（可自定义修改）
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              支持自定义各模块启停、适用零件类型、判定等级与补充条件，修改后即时生效。
            </p>
          </div>
          <div className="bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-1 divide-y divide-[#EEF1F8] dark:divide-[#2E3444]/80 overflow-hidden">
            {coreModuleConfigs.map((mod) => (
              <div
                key={mod.id}
                className={`px-4 py-3.5 flex items-start justify-between gap-3 transition-colors ${
                  mod.enabled ? '' : 'opacity-60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-mono font-semibold text-[#1A56DB] dark:text-[#82B1FF]">
                      {mod.ruleCode}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {mod.name}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {mod.applicableCategories.map((c) => PART_CATEGORY_LABELS[c]).join(' / ')}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={
                        mod.severity === 'fail'
                          ? 'text-red-700 dark:text-red-400 font-medium'
                          : 'text-amber-700 dark:text-amber-400 font-medium'
                      }
                    >
                      {mod.severity === 'fail' ? '红区阻断' : '需复核'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {mod.description}
                  </p>
                  {mod.customGuidance && (
                    <p className="mt-1 text-[11px] text-[#1A56DB] dark:text-[#82B1FF] leading-relaxed">
                      自定义条件：{mod.customGuidance}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  <button
                    type="button"
                    onClick={() => startEditCore(mod)}
                    className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#1A56DB] dark:hover:text-[#82B1FF] hover:bg-[#D8E5FF]/50 dark:hover:bg-[#1B386E]/60 rounded-lg transition-colors cursor-pointer"
                    title="自定义修改此核心模块"
                    aria-label={`编辑 ${mod.name}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mod.enabled}
                    onClick={() => toggleCoreModule(mod.id)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors ${
                      mod.enabled
                        ? 'bg-[#1A56DB] dark:bg-[#3B76F6] border-transparent'
                        : 'bg-[#E6EAF3] dark:bg-[#262B38] border-[#C5CEE0] dark:border-[#394156]'
                    }`}
                    title={mod.enabled ? '点击暂停此核心模块' : '点击启用此核心模块'}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white m3-elev-1 transition-transform ${
                        mod.enabled ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Pluggable Extension Rules */}
        <section className="lg:col-span-6 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              可插拔扩展审图规则
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              开启的规则将在下一次自动审图时动态注入解析管线，并输出至同一份审核报告中。
            </p>
          </div>
          <div className="bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-1 divide-y divide-[#EEF1F8] dark:divide-[#2E3444]/80 overflow-hidden">
            {customRules.map((rule) => (
              <div key={rule.id} className="px-4 py-3.5 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-mono font-semibold text-slate-500 dark:text-slate-400">
                      {rule.code}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {rule.name}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {rule.applicableCategories.map((c) => PART_CATEGORY_LABELS[c]).join(' / ')}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {rule.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  <button
                    type="button"
                    onClick={() => startEditCustomRule(rule)}
                    className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#1A56DB] dark:hover:text-[#82B1FF] hover:bg-[#D8E5FF]/50 dark:hover:bg-[#1B386E]/60 rounded-lg transition-colors cursor-pointer"
                    title="编辑扩展规则"
                    aria-label={`编辑 ${rule.name}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={rule.enabled}
                    onClick={() => toggleRule(rule.id)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors ${
                      rule.enabled
                        ? 'bg-[#1A56DB] dark:bg-[#3B76F6] border-transparent'
                        : 'bg-[#E6EAF3] dark:bg-[#262B38] border-[#C5CEE0] dark:border-[#394156]'
                    }`}
                    title={rule.enabled ? '点击禁用该扩展规则' : '点击启用该扩展规则'}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white m3-elev-1 transition-transform ${
                        rule.enabled ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                  {!rule.isBuiltInExtension && (
                    <button
                      type="button"
                      onClick={() => deleteRule(rule.id)}
                      className="p-1 text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 rounded-lg cursor-pointer"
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
      <section className="space-y-3 pt-4 border-t border-[#DCE1EC] dark:border-[#2E3444]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              外部系统集成与插件接口契约
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              支持通过 REST API 对接企业 PDM、PLM 或图文档管理系统，或在服务端注册新的 AuditRulePlugin 插件。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFetchSchema}
              disabled={loadingSchema}
              className="m3-interactive inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl m3-elev-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSchema ? 'animate-spin' : ''}`} />
              <span>调试 GET /api/rules/schema</span>
            </button>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="m3-interactive inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] hover:bg-[#EEF1F8] dark:hover:bg-[#262B38] rounded-xl m3-elev-1 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? '已复制' : '复制接口示例'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <pre className="bg-[#121620] text-slate-100 border border-[#2E3444] rounded-2xl m3-elev-1 p-4 text-xs font-mono leading-relaxed overflow-x-auto">
            <code>{PLUGIN_INTERFACE_SNIPPET}</code>
          </pre>

          <div className="bg-white dark:bg-[#1D212B] border border-[#DCE1EC] dark:border-[#2E3444] rounded-2xl m3-elev-1 flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DCE1EC] dark:border-[#2E3444] bg-[#EEF1F8]/70 dark:bg-[#171A21] flex items-center justify-between text-xs">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                GET /api/rules/schema 实时响应
              </span>
              <span className="text-slate-500 dark:text-slate-400">JSON Schema</span>
            </div>
            {liveSchema ? (
              <pre className="p-4 text-[11px] font-mono text-slate-700 dark:text-slate-200 overflow-auto max-h-[340px] leading-relaxed">
                <code>{liveSchema}</code>
              </pre>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                点击右上角「调试 GET /api/rules/schema」可实时拉取服务端注册的核心插件、默认材质矩阵及接口说明。
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
