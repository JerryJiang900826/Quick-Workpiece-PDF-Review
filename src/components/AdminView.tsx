import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, Layers, ListChecks, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import {
  CoreModuleConfig,
  CustomAuditRule,
  MaterialRule,
  RulesSnapshot,
} from '../shared/auditTypes';
import { DEFAULT_MATERIAL_RULES } from '../shared/ruleEngine';
import { AdminAuthError, fetchRules, saveRulesToServer } from '../utils/adminApi';
import { MaterialMatrixView } from './MaterialMatrixView';
import { ExtensionRulesView } from './ExtensionRulesView';

interface AdminViewProps {
  token: string;
  onLogout: () => void;
  /** 登录过期或令牌无效 */
  onUnauthorized: () => void;
  /** 规则保存成功后通知外层重算已有审图结果 */
  onRulesSaved: () => void;
}

type AdminSection = 'materials' | 'modules';

const LEGACY_KEYS = {
  materials: 'mech_audit_material_rules_v1',
  custom: 'mech_audit_custom_rules_v1',
  core: 'mech_audit_core_modules_v1',
};

function readLegacyArray<T>(key: string): T[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

export const AdminView: React.FC<AdminViewProps> = ({ token, onLogout, onUnauthorized, onRulesSaved }) => {
  const [snapshot, setSnapshot] = useState<RulesSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [section, setSection] = useState<AdminSection>('materials');
  const [hasLegacy, setHasLegacy] = useState<boolean>(
    () => Boolean(readLegacyArray(LEGACY_KEYS.materials) || readLegacyArray(LEGACY_KEYS.core) || readLegacyArray(LEGACY_KEYS.custom)),
  );

  const handleError = useCallback(
    (err: unknown, setter: (msg: string) => void) => {
      if (err instanceof AdminAuthError) {
        onUnauthorized();
        return;
      }
      setter((err as Error)?.message || '操作失败');
    },
    [onUnauthorized],
  );

  useEffect(() => {
    let cancelled = false;
    fetchRules(token)
      .then((snap) => {
        if (!cancelled) setSnapshot(snap);
      })
      .catch((err) => {
        if (!cancelled) handleError(err, setLoadError);
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleError]);

  const save = useCallback(
    async (patch: Partial<Pick<RulesSnapshot, 'materialRules' | 'coreModuleConfigs' | 'customRules'>>) => {
      setSaving(true);
      setSaveError(null);
      try {
        const next = await saveRulesToServer(token, patch);
        setSnapshot(next);
        onRulesSaved();
      } catch (err) {
        handleError(err, setSaveError);
      } finally {
        setSaving(false);
      }
    },
    [token, handleError, onRulesSaved],
  );

  const importLegacy = async () => {
    const materials = readLegacyArray<MaterialRule>(LEGACY_KEYS.materials);
    const core = readLegacyArray<CoreModuleConfig>(LEGACY_KEYS.core);
    const custom = readLegacyArray<CustomAuditRule>(LEGACY_KEYS.custom);
    const patch: Partial<Pick<RulesSnapshot, 'materialRules' | 'coreModuleConfigs' | 'customRules'>> = {};
    if (materials) {
      const have = new Set(materials.map((m) => m.id));
      // V1 数据里没有 V2 新增的材质，导入时一并补上
      patch.materialRules = [...materials, ...DEFAULT_MATERIAL_RULES.filter((m) => !have.has(m.id) && m.pendingSetup)];
    }
    if (core) patch.coreModuleConfigs = core;
    if (custom) patch.customRules = custom;
    await save(patch);
    try {
      Object.values(LEGACY_KEYS).forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
    setHasLegacy(false);
  };

  const pendingCount = snapshot?.materialRules.filter((m) => m.pendingSetup).length ?? 0;

  const tiles: Array<{ id: AdminSection; label: string; sub: string; Icon: typeof Layers; tone: string }> = [
    {
      id: 'materials',
      label: '材质工艺规范',
      sub: snapshot
        ? `${snapshot.materialRules.length} 种材质${pendingCount > 0 ? ` · ${pendingCount} 种待设置` : ''}`
        : '加载中…',
      Icon: Layers,
      tone: 'bg-[#2D5BFF] text-white',
    },
    {
      id: 'modules',
      label: '审图模块与扩展规则',
      sub: snapshot ? `R1–R7 · ${snapshot.customRules.length} 条扩展规则` : '加载中…',
      Icon: ListChecks,
      tone: 'bg-[#7C5CFF] text-white',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-6 py-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[28px] leading-9 font-bold text-slate-900 dark:text-slate-100">管理后台 · 审图规则</h1>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4EAFF] dark:bg-[#1B2A5C] text-[#1F46D6] dark:text-[#A8C0FF] px-3 py-1 text-[13px] font-bold">
          <ShieldCheck className="w-4 h-4" />
          仅管理员可查看和修改
        </span>
        <div className="flex-1" />
        {saving && (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            保存中…
          </span>
        )}
        {snapshot && snapshot.revision > 0 && (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            第 {snapshot.revision} 次保存 · {new Date(snapshot.updatedAt).toLocaleString('zh-CN')}
          </span>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 h-11 px-4 rounded-2xl border-[1.5px] border-[#C5CDDF] dark:border-[#394156] bg-white dark:bg-[#171C28] text-sm font-bold text-slate-900 dark:text-slate-100 hover:bg-[#F0F3FA] dark:hover:bg-[#1F2535] cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          退出管理员
        </button>
      </div>

      {loadError && (
        <p role="alert" className="mt-4 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 px-4 py-3 text-sm">
          规则加载失败：{loadError}
        </p>
      )}
      {saveError && (
        <p role="alert" className="mt-4 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 px-4 py-3 text-sm">
          保存失败：{saveError}
        </p>
      )}

      {hasLegacy && snapshot && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-[#FFF4CC] dark:bg-[#3A3210] text-[#5C4700] dark:text-[#F5DC7A] px-4 py-3 text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span className="flex-1 min-w-[240px]">
            检测到这台电脑的浏览器里保存着 V1 的审图规则。V2 的规则统一保存在服务端，可以一键导入（会覆盖服务端当前对应的规则）。
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={importLegacy}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0B1220] text-white text-sm font-bold disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            导入到服务器
          </button>
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {tiles.map(({ id, label, sub, Icon, tone }) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setSection(id)}
              className={`flex items-center gap-4 p-4 rounded-3xl text-left bg-white dark:bg-[#171C28] border-2 cursor-pointer transition-colors ${
                active ? 'border-[#0B1220] dark:border-[#FFD21F]' : 'border-transparent hover:bg-[#F5F7FC] dark:hover:bg-[#1F2535]'
              }`}
            >
              <span className={`w-14 h-14 rounded-[20px] flex items-center justify-center shrink-0 ${tone}`}>
                <Icon className="w-8 h-8" />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-bold text-slate-900 dark:text-slate-100">{label}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">{sub}</span>
              </span>
            </button>
          );
        })}
      </div>

      {!snapshot && !loadError && (
        <div className="mt-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          正在读取服务端规则…
        </div>
      )}

      {snapshot && section === 'materials' && (
        <MaterialMatrixView
          materialRules={snapshot.materialRules}
          onChangeMaterialRules={(rules) => void save({ materialRules: rules })}
        />
      )}
      {snapshot && section === 'modules' && (
        <ExtensionRulesView
          coreModuleConfigs={snapshot.coreModuleConfigs}
          onChangeCoreModuleConfigs={(configs) => void save({ coreModuleConfigs: configs })}
          customRules={snapshot.customRules}
          onChangeCustomRules={(rules) => void save({ customRules: rules })}
        />
      )}
    </div>
  );
};
