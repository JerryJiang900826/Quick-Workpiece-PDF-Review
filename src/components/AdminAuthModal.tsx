import React, { useEffect, useState } from 'react';
import {
  Check,
  Cpu,
  History,
  KeyRound,
  Lock,
  RotateCcw,
  Shield,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import {
  AdminAuthStatus,
  AuditEngineType,
  EnginePublicConfig,
  RulesSnapshotMeta,
} from '../shared/auditTypes';

import { IconMaterialPalette, IconRuleGears } from './EngineeringIcons';

interface AdminAuthModalProps {
  isOpen: boolean;
  initialTab?: ModalTab;
  onClose: () => void;
  authStatus: AdminAuthStatus;
  adminToken: string | null;
  engineConfig: EnginePublicConfig | null;
  onAuthUpdated: (token: string | null, status: AdminAuthStatus) => void;
  onOpenAdminPage?: (page: 'materials' | 'extensions') => void;
  onEngineSaved: (next: EnginePublicConfig) => void;
  onRulesRestored: () => Promise<void>;
}

type ModalTab = 'auth' | 'engine' | 'snapshots';

const AGY_MODEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'gemini-4-hydrogen-low', label: 'gemini-4-hydrogen-low（极速推荐 · 约 12~20s）' },
  { value: 'gemini-4-hydrogen-medium', label: 'gemini-4-hydrogen-medium（均衡 · 约 20~35s）' },
  { value: 'gemini-4-hydrogen-high', label: 'gemini-4-hydrogen-high（深度 · 约 35~55s）' },
  { value: 'gemini-4-neon-low', label: 'gemini-4-neon-low（高精快速 · 约 20~35s）' },
  { value: 'gemini-4-neon-medium', label: 'gemini-4-neon-medium（旗舰深度 · 约 55~80s）' },
  { value: 'gemini-4-neon-high', label: 'gemini-4-neon-high（最高精度 · 约 70~110s）' },
  { value: 'claude-sonnet-5-5-low', label: 'claude-sonnet-5-5-low（均衡快速）' },
  { value: 'claude-sonnet-5-5-medium', label: 'claude-sonnet-5-5-medium（深度分析）' },
];

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  initialTab = 'auth',
  onClose,
  authStatus,
  adminToken,
  engineConfig,
  onAuthUpdated,
  onOpenAdminPage,
  onEngineSaved,
  onRulesRestored,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Engine form state
  const [activeEngine, setActiveEngine] = useState<AuditEngineType>('agy-cli');
  const [agyBinary, setAgyBinary] = useState('agy');
  const [agyStdModel, setAgyStdModel] = useState('gemini-4-hydrogen-low');
  const [agyStrictModel, setAgyStrictModel] = useState('gemini-4-hydrogen-medium');
  const [agyTimeout, setAgyTimeout] = useState(120);
  const [agyConcurrency, setAgyConcurrency] = useState(3);
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState('');
  const [openaiModel, setOpenaiModel] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');

  const [snapshots, setSnapshots] = useState<RulesSnapshotMeta[]>([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setError(null);
    setNotice(null);
    setPassword('');
    setConfirmPassword('');
    setCurrentPwd('');
    setNewPwd('');
    if (engineConfig) {
      setActiveEngine(engineConfig.activeEngine);
      setAgyBinary(engineConfig.agyCli.binaryPath);
      setAgyStdModel(engineConfig.agyCli.standardModel);
      setAgyStrictModel(engineConfig.agyCli.strictModel);
      setAgyTimeout(engineConfig.agyCli.timeoutSec);
      setAgyConcurrency(engineConfig.agyCli.maxConcurrency);
      setGeminiModel(engineConfig.geminiApi.model);
      setOpenaiBaseUrl(engineConfig.openaiCompat.baseUrl);
      setOpenaiModel(engineConfig.openaiCompat.model);
      setGeminiApiKey('');
      setOpenaiApiKey('');
    }
  }, [isOpen, engineConfig]);

  useEffect(() => {
    if (!isOpen || tab !== 'snapshots') return;
    setLoadingSnapshots(true);
    fetch('/api/config/snapshots')
      .then((r) => r.json())
      .then((data) => setSnapshots(Array.isArray(data?.snapshots) ? data.snapshots : []))
      .catch(() => setSnapshots([]))
      .finally(() => setLoadingSnapshots(false));
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const authHeaders = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
  });

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (password.length < 4) {
      setError('管理员口令长度至少 4 位字符。');
      return;
    }
    if (password !== confirmPassword) {
      setError('两次输入的口令不一致。');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim() || 'admin', password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '初始化失败');
      onAuthUpdated(data.token, data.status);
      setPassword('');
      setConfirmPassword('');
      setNotice('管理员口令已初始化并解锁，现可修改后台审图规则与引擎配置。');
    } catch (err: any) {
      setError(err?.message || '初始化失败');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '解锁失败');
      onAuthUpdated(data.token, data.status);
      setPassword('');
      setNotice('已解锁管理员权限（本次会话有效期 8 小时）。');
    } catch (err: any) {
      setError(err?.message || '口令验证失败');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await fetch('/api/admin/logout', { method: 'POST', headers: authHeaders() });
      onAuthUpdated(null, { ...authStatus, authenticated: false, expiresAt: undefined });
      setNotice('已锁定管理员权限，后台规则现处于只读保护状态。');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ currentPassword: currentPwd, newPassword: newPwd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '修改失败');
      setCurrentPwd('');
      setNewPwd('');
      setNotice('管理员口令已更新。');
    } catch (err: any) {
      setError(err?.message || '修改口令失败');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePolicy = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/policy', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ requireAdminForRules: !authStatus.requireAdminForRules }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '策略更新失败');
      onAuthUpdated(adminToken, data);
      setNotice(
        data.requireAdminForRules
          ? '已开启严格保护：仅管理员可修改材质规范、核心模块与扩展规则。'
          : '已切换为开放配置模式：未解锁也可编辑规则。',
      );
    } catch (err: any) {
      setError(err?.message || '更新保护策略失败');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEngine = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch('/api/system/engine', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          activeEngine,
          agyCli: {
            binaryPath: agyBinary.trim() || 'agy',
            standardModel: agyStdModel,
            strictModel: agyStrictModel,
            timeoutSec: Number(agyTimeout) || 120,
            maxConcurrency: Number(agyConcurrency) || 2,
          },
          geminiApi: {
            model: geminiModel.trim() || 'gemini-2.5-flash',
            ...(geminiApiKey.trim() ? { apiKey: geminiApiKey.trim() } : {}),
          },
          openaiCompat: {
            baseUrl: openaiBaseUrl.trim(),
            model: openaiModel.trim(),
            ...(openaiApiKey.trim() ? { apiKey: openaiApiKey.trim() } : {}),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '保存引擎配置失败');
      onEngineSaved(data.engineConfig);
      setGeminiApiKey('');
      setOpenaiApiKey('');
      setNotice('AI 审图引擎配置已保存并即时生效。');
    } catch (err: any) {
      setError(err?.message || '保存引擎配置失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreSnapshot = async (id: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/config/snapshots/${id}/restore`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || '回滚失败');
      await onRulesRestored();
      setNotice(`已从快照 ${id} 恢复材质规范与审图规则。`);
    } catch (err: any) {
      setError(err?.message || '回滚快照失败');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 text-[13px] border border-black/[0.1] dark:border-white/[0.12] rounded-[12px] bg-white dark:bg-[#0D1017] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#FF6900]';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#151923] border border-black/[0.08] dark:border-white/[0.1] rounded-[22px] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E5E8F0] dark:border-[#252E42] flex items-center justify-between gap-3 bg-[#151821] text-white">
          <div className="flex items-center gap-2">
            {authStatus.authenticated ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            ) : (
              <Shield className="w-4 h-4 text-[#FF6900]" />
            )}
            <h2 className="typo-h2 text-white">管理员控制台</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Flat Tabs */}
        <div className="px-5 border-b border-[#E5E8F0] dark:border-[#252E42] flex items-center gap-5 bg-white dark:bg-[#141822]">
          {(
            [
              { id: 'auth', label: '权限与口令', Icon: KeyRound },
              { id: 'engine', label: 'AI 审图引擎', Icon: Cpu },
              { id: 'snapshots', label: '规则快照回滚', Icon: History },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  setError(null);
                  setNotice(null);
                }}
                className={`relative py-2.5 inline-flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer ${
                  active
                    ? 'text-[#FF6900]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#FF6900]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4">
          {error && (
            <div className="px-3 py-2 text-[12px] text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-md">
              {error}
            </div>
          )}
          {notice && (
            <div className="px-3 py-2 text-[12px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-md">
              {notice}
            </div>
          )}

          {tab === 'auth' && (
            <div className="space-y-4">
              {!authStatus.initialized ? (
                <form onSubmit={handleSetup} className="space-y-3">
                  <div className="p-3 bg-[#F0F3F8] dark:bg-[#1E242E] border border-[#D8DEE9] dark:border-[#2C3545] rounded-md text-[12px] text-slate-700 dark:text-slate-300">
                    首次使用请设置管理员口令。设置完成后，材质规范、核心审图模块、扩展规则与引擎配置将持久化保存在服务端，并受管理员权限保护。
                  </div>
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      管理员名称
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      设置管理员口令（至少 4 位）
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputCls}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      确认口令
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="ios-btn w-full py-2.5 text-[13px] font-semibold text-white bg-[#FF6900] hover:bg-[#E85D00] cursor-pointer disabled:opacity-50"
                  >
                    {busy ? '正在初始化...' : '完成初始化并解锁管理员'}
                  </button>
                </form>
              ) : !authStatus.authenticated ? (
                <form onSubmit={handleLogin} className="space-y-3">
                  <div className="p-3 bg-[#F4F5F7] dark:bg-[#1C2230] border border-black/[0.06] dark:border-white/[0.08] rounded-[14px] text-[12px] text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#FF6900] shrink-0" />
                    <span>材质工艺规范与后台审图规则仅对管理员开放。输入口令解锁后台。</span>
                  </div>
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      管理员口令（账号：{authStatus.username}）
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="请输入管理员口令"
                      className={inputCls}
                      autoFocus
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="ios-btn w-full py-2.5 inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold text-white bg-[#FF6900] hover:bg-[#E85D00] cursor-pointer disabled:opacity-50"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>{busy ? '验证中...' : '解锁管理员后台'}</span>
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-[16px] flex items-center justify-between gap-3">
                    <div className="text-[12px] text-emerald-900 dark:text-emerald-200">
                      <div className="font-semibold">管理员后台已解锁：{authStatus.username}</div>
                      {authStatus.expiresAt && (
                        <div className="mt-0.5 text-emerald-700 dark:text-emerald-400 font-mono">
                          有效期至 {new Date(authStatus.expiresAt).toLocaleString('zh-CN')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={busy}
                      className="ios-btn px-3 py-1.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-[#1C2230] border border-black/[0.1] dark:border-white/[0.12] hover:bg-[#F4F5F7] cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>锁定退出</span>
                    </button>
                  </div>

                  {/* Quick Jump to Admin-Only Background Pages */}
                  {onOpenAdminPage && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenAdminPage('materials')}
                        className="ios-btn p-3 text-left bg-[#F4F5F7] dark:bg-[#1C2230] hover:bg-[#FFF2E8] dark:hover:bg-[#FF6900]/15 border border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5 cursor-pointer"
                      >
                        <IconMaterialPalette className="w-6 h-6 shrink-0" />
                        <div>
                          <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                            材质工艺规范
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            查看与维护表处/硬度矩阵
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenAdminPage('extensions')}
                        className="ios-btn p-3 text-left bg-[#F4F5F7] dark:bg-[#1C2230] hover:bg-[#FFF2E8] dark:hover:bg-[#FF6900]/15 border border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5 cursor-pointer"
                      >
                        <IconRuleGears className="w-6 h-6 shrink-0" />
                        <div>
                          <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                            审图核心规则
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            配置 R1–R7 与扩展规则
                          </div>
                        </div>
                      </button>
                    </div>
                  )}

                  {/* Protection Policy Toggle */}
                  <div className="p-3.5 border border-black/[0.07] dark:border-white/[0.08] rounded-[16px] flex items-center justify-between gap-3">
                    <div>
                      <div className="typo-h3 text-slate-900 dark:text-slate-100">
                        仅管理员可查看并修改后台规则
                      </div>
                      <p className="typo-caption text-slate-500 dark:text-slate-400 mt-0.5">
                        锁定退出后，左侧「材质」「规则」后台入口自动隐藏。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleTogglePolicy}
                      disabled={busy}
                      className={`ios-btn px-3 py-1 text-[12px] font-semibold border cursor-pointer ${
                        authStatus.requireAdminForRules
                          ? 'bg-[#FF6900] text-white border-[#FF6900]'
                          : 'bg-white dark:bg-[#1C2230] text-slate-700 dark:text-slate-300 border-black/[0.1]'
                      }`}
                    >
                      {authStatus.requireAdminForRules ? '已开启保护' : '已关闭保护'}
                    </button>
                  </div>

                  {/* Change Password */}
                  <form
                    onSubmit={handleChangePassword}
                    className="p-3.5 border border-[#D8DEE9] dark:border-[#2C3545] rounded-md space-y-2.5"
                  >
                    <h3 className="typo-h3 text-slate-900 dark:text-slate-100">修改管理员口令</h3>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="password"
                        value={currentPwd}
                        onChange={(e) => setCurrentPwd(e.target.value)}
                        placeholder="当前口令"
                        className={inputCls}
                      />
                      <input
                        type="password"
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder="新口令（至少 4 位）"
                        className={inputCls}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy || !currentPwd || !newPwd}
                      className="px-3 py-1.5 text-[12px] font-medium text-white bg-slate-800 hover:bg-slate-900 dark:bg-slate-200 dark:text-slate-900 rounded-md cursor-pointer disabled:opacity-40"
                    >
                      更新口令
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {tab === 'engine' && (
            <form onSubmit={handleSaveEngine} className="space-y-4">
              {!authStatus.authenticated && (
                <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-md text-[12px] text-amber-800 dark:text-amber-300">
                  当前未解锁管理员权限，仅可查看当前引擎配置；解锁后可切换引擎与参数。
                </div>
              )}

              <div>
                <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1.5">
                  主力 AI 审图引擎
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'agy-cli', label: '本机 agy CLI', desc: '免 API Key（默认）' },
                      { id: 'gemini-api', label: 'Gemini API', desc: '直连官方密钥' },
                      { id: 'openai-compat', label: '兼容视觉 API', desc: '国产/内网 VLM' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!authStatus.authenticated}
                      onClick={() => setActiveEngine(item.id)}
                      className={`p-2.5 text-left rounded-md border cursor-pointer disabled:opacity-60 ${
                        activeEngine === item.id
                          ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#E8F0FE] dark:bg-[#1A2D4D]'
                          : 'border-[#D8DEE9] dark:border-[#2C3545] bg-white dark:bg-[#0F1217]'
                      }`}
                    >
                      <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {activeEngine === 'agy-cli' && (
                <div className="p-3.5 border border-[#D8DEE9] dark:border-[#2C3545] rounded-md space-y-3 bg-[#F5F7FA] dark:bg-[#1E242E]/50">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        标准审核模型（极速）
                      </label>
                      <select
                        value={agyStdModel}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setAgyStdModel(e.target.value)}
                        className={inputCls}
                      >
                        {AGY_MODEL_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        高级审核模型（深度）
                      </label>
                      <select
                        value={agyStrictModel}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setAgyStrictModel(e.target.value)}
                        className={inputCls}
                      >
                        {AGY_MODEL_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        CLI 路径
                      </label>
                      <input
                        type="text"
                        value={agyBinary}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setAgyBinary(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        单图超时（秒）
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={300}
                        value={agyTimeout}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setAgyTimeout(Number(e.target.value))}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        最大并发路数（1–9）
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={9}
                        value={agyConcurrency}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setAgyConcurrency(Number(e.target.value))}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeEngine === 'gemini-api' && (
                <div className="p-3.5 border border-[#D8DEE9] dark:border-[#2C3545] rounded-md space-y-3 bg-[#F5F7FA] dark:bg-[#1E242E]/50">
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      模型名称
                    </label>
                    <input
                      type="text"
                      value={geminiModel}
                      disabled={!authStatus.authenticated}
                      onChange={(e) => setGeminiModel(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      GEMINI_API_KEY（{engineConfig?.geminiApi.hasApiKey ? '已配置，留空保持不变' : '未配置'}）
                    </label>
                    <input
                      type="password"
                      value={geminiApiKey}
                      disabled={!authStatus.authenticated}
                      onChange={(e) => setGeminiApiKey(e.target.value)}
                      placeholder="留空则沿用环境变量或既有密钥"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
              )}

              {activeEngine === 'openai-compat' && (
                <div className="p-3.5 border border-[#D8DEE9] dark:border-[#2C3545] rounded-md space-y-3 bg-[#F5F7FA] dark:bg-[#1E242E]/50">
                  <div>
                    <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                      API Base URL（例如 https://dashscope.aliyuncs.com/compatible-mode/v1）
                    </label>
                    <input
                      type="text"
                      value={openaiBaseUrl}
                      disabled={!authStatus.authenticated}
                      onChange={(e) => setOpenaiBaseUrl(e.target.value)}
                      placeholder="https://.../v1"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        视觉模型名（如 qwen-vl-max）
                      </label>
                      <input
                        type="text"
                        value={openaiModel}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setOpenaiModel(e.target.value)}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block typo-h4 text-slate-700 dark:text-slate-300 mb-1">
                        API Key（{engineConfig?.openaiCompat.hasApiKey ? '已配置' : '可选'}）
                      </label>
                      <input
                        type="password"
                        value={openaiApiKey}
                        disabled={!authStatus.authenticated}
                        onChange={(e) => setOpenaiApiKey(e.target.value)}
                        placeholder="留空保持不变"
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {authStatus.authenticated && (
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busy ? '保存中...' : '保存引擎配置'}</span>
                </button>
              )}
            </form>
          )}

          {tab === 'snapshots' && (
            <div className="space-y-3">
              <p className="typo-caption text-slate-500 dark:text-slate-400">
                每次管理员变更材质矩阵或审图规则前，系统自动留存历史快照（最近 20 份），支持一键回滚。
              </p>
              {loadingSnapshots ? (
                <div className="py-6 text-center text-[12px] text-slate-500">正在加载历史快照...</div>
              ) : snapshots.length === 0 ? (
                <div className="py-6 text-center text-[12px] text-slate-500 border border-dashed border-[#D8DEE9] dark:border-[#2C3545] rounded-md">
                  暂无历史修改快照
                </div>
              ) : (
                <div className="divide-y divide-[#D8DEE9] dark:divide-[#2C3545] border border-[#D8DEE9] dark:border-[#2C3545] rounded-md">
                  {snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-[#0F1217]"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
                          {snap.reason}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {new Date(snap.createdAt).toLocaleString('zh-CN')} · 操作人：{snap.updatedBy}
                        </div>
                      </div>
                      {authStatus.authenticated && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRestoreSnapshot(snap.id)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-slate-700 dark:text-slate-200 bg-[#F0F3F8] dark:bg-[#1E242E] hover:bg-[#E7ECF4] dark:hover:bg-[#272F3D] border border-[#D8DEE9] dark:border-[#3B465B] rounded-md cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>回滚</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
