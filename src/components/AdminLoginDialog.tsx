import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Loader2, X } from 'lucide-react';
import { adminLogin } from '../utils/adminApi';

interface AdminLoginDialogProps {
  onClose: () => void;
  onLoggedIn: (token: string) => void;
}

export const AdminLoginDialog: React.FC<AdminLoginDialogProps> = ({ onClose, onLoggedIn }) => {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { token } = await adminLogin(password);
      onLoggedIn(token);
    } catch (err: any) {
      setError(err?.message || '登录失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/60 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="管理员登录"
        className="w-full max-w-sm rounded-[28px] bg-white dark:bg-[#171C28] p-6 text-slate-900 dark:text-slate-100 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-[#00BFA6] text-[#0B1220] flex items-center justify-center shrink-0">
            <KeyRound className="w-6 h-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold leading-6">管理员登录</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">登录后才能进入管理后台，查看和修改审图规则</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="mt-5 block text-xs font-semibold text-slate-700 dark:text-slate-300" htmlFor="admin-password">
          管理员口令
        </label>
        <input
          id="admin-password"
          ref={inputRef}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1.5 w-full h-12 px-4 rounded-2xl border border-[#C5CDDF] dark:border-[#394156] bg-white dark:bg-[#0F131C] text-sm focus:outline-none focus:ring-2 focus:ring-[#7C5CFF]"
        />

        {error && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-700 dark:text-red-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!password || busy}
          className="mt-5 w-full h-12 rounded-2xl bg-[#0B1220] dark:bg-[#FFD21F] text-white dark:text-[#0B1220] text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{busy ? '登录中…' : '登录'}</span>
        </button>
      </form>
    </div>
  );
};
