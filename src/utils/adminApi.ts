import { RulesSnapshot } from '../shared/auditTypes';

const TOKEN_KEY = 'mech_audit_admin_token_v2';

export class AdminAuthError extends Error {}

export function getStoredAdminToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeAdminToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // 隐私模式等场景下无法写入，本次会话内仍可使用内存中的令牌
  }
}

export function clearAdminToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    // 非 JSON 响应
  }
  if (res.status === 401 && token) {
    throw new AdminAuthError(payload?.error || '管理员登录已过期，请重新登录。');
  }
  if (!res.ok) {
    throw new Error(payload?.error || `请求失败 (${res.status})`);
  }
  return payload as T;
}

export async function adminLogin(password: string): Promise<{ token: string; expiresAt: number }> {
  return request('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
}

export async function checkAdminSession(token: string): Promise<boolean> {
  try {
    await request('/api/admin/session', {}, token);
    return true;
  } catch {
    return false;
  }
}

export function fetchRules(token: string): Promise<RulesSnapshot> {
  return request('/api/rules', {}, token);
}

export function saveRulesToServer(
  token: string,
  patch: Partial<Pick<RulesSnapshot, 'materialRules' | 'coreModuleConfigs' | 'customRules'>>,
): Promise<RulesSnapshot> {
  return request('/api/rules', { method: 'PUT', body: JSON.stringify(patch) }, token);
}

/** 重算：规则由服务端提供，客户端只传图面提取数据 */
export function reEvaluateOnServer<T>(body: Record<string, unknown>): Promise<T> {
  return request('/api/rules/re-evaluate', { method: 'POST', body: JSON.stringify(body) });
}
