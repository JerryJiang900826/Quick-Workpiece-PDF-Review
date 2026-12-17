import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { AdminAuthStatus } from '../shared/auditTypes';

interface PersistedAuthData {
  initialized: boolean;
  username: string;
  salt: string;
  passwordHash: string;
  requireAdminForRules: boolean;
  updatedAt: string;
}

interface AdminSession {
  username: string;
  expiresAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

const activeSessions = new Map<string, AdminSession>();

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function readAuthData(): Promise<PersistedAuthData> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedAuthData>;
    return {
      initialized: Boolean(parsed.initialized && parsed.passwordHash && parsed.salt),
      username: parsed.username || 'admin',
      salt: parsed.salt || '',
      passwordHash: parsed.passwordHash || '',
      requireAdminForRules: parsed.requireAdminForRules !== false,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return {
      initialized: false,
      username: 'admin',
      salt: '',
      passwordHash: '',
      requireAdminForRules: true,
      updatedAt: new Date().toISOString(),
    };
  }
}

async function writeAuthData(data: PersistedAuthData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(AUTH_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function validateSessionToken(token: string | null): AdminSession | null {
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return null;
  }
  return session;
}

function issueSession(username: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  activeSessions.set(token, { username, expiresAt: expiresAtMs });
  return { token, expiresAt: new Date(expiresAtMs).toISOString() };
}

export async function getAdminAuthStatus(token: string | null): Promise<AdminAuthStatus> {
  const auth = await readAuthData();
  const session = validateSessionToken(token);
  return {
    initialized: auth.initialized,
    authenticated: Boolean(session),
    username: session?.username || auth.username,
    requireAdminForRules: auth.requireAdminForRules,
    expiresAt: session ? new Date(session.expiresAt).toISOString() : undefined,
  };
}

export async function setupAdminPassword(username: string, password: string): Promise<{
  token: string;
  status: AdminAuthStatus;
}> {
  const auth = await readAuthData();
  if (auth.initialized) {
    throw new Error('管理员口令已初始化，请直接登录或在登录后修改口令。');
  }
  const cleanUser = (username || 'admin').trim() || 'admin';
  if (!password || password.length < 4) {
    throw new Error('管理员口令长度至少为 4 位字符。');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const next: PersistedAuthData = {
    initialized: true,
    username: cleanUser,
    salt,
    passwordHash: hashPassword(password, salt),
    requireAdminForRules: true,
    updatedAt: new Date().toISOString(),
  };
  await writeAuthData(next);
  const { token, expiresAt } = issueSession(cleanUser);
  return {
    token,
    status: {
      initialized: true,
      authenticated: true,
      username: cleanUser,
      requireAdminForRules: next.requireAdminForRules,
      expiresAt,
    },
  };
}

export async function loginAdmin(password: string): Promise<{
  token: string;
  status: AdminAuthStatus;
}> {
  const auth = await readAuthData();
  if (!auth.initialized) {
    throw new Error('尚未设置管理员口令，请先完成首次初始化。');
  }
  const candidate = hashPassword(password || '', auth.salt);
  if (!safeEqualHex(candidate, auth.passwordHash)) {
    throw new Error('管理员口令不正确，请重试。');
  }
  const { token, expiresAt } = issueSession(auth.username);
  return {
    token,
    status: {
      initialized: true,
      authenticated: true,
      username: auth.username,
      requireAdminForRules: auth.requireAdminForRules,
      expiresAt,
    },
  };
}

export function logoutAdmin(token: string | null): void {
  if (token) activeSessions.delete(token);
}

export async function changeAdminPassword(
  token: string | null,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const session = validateSessionToken(token);
  if (!session) {
    throw new Error('请先解锁管理员权限后再修改口令。');
  }
  if (!newPassword || newPassword.length < 4) {
    throw new Error('新口令长度至少为 4 位字符。');
  }
  const auth = await readAuthData();
  const candidate = hashPassword(currentPassword || '', auth.salt);
  if (!safeEqualHex(candidate, auth.passwordHash)) {
    throw new Error('当前口令验证失败。');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  await writeAuthData({
    ...auth,
    salt,
    passwordHash: hashPassword(newPassword, salt),
    updatedAt: new Date().toISOString(),
  });
}

export async function setRuleProtectionPolicy(
  token: string | null,
  requireAdminForRules: boolean,
): Promise<AdminAuthStatus> {
  const session = validateSessionToken(token);
  if (!session) {
    throw new Error('仅管理员可更改权限保护策略。');
  }
  const auth = await readAuthData();
  await writeAuthData({
    ...auth,
    requireAdminForRules: Boolean(requireAdminForRules),
    updatedAt: new Date().toISOString(),
  });
  return getAdminAuthStatus(token);
}

/**
 * Express middleware that enforces admin authorization on rule/engine mutation APIs.
 */
export async function requireAdminForMutation(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = await readAuthData();
    const token = extractBearerToken(req);
    const session = validateSessionToken(token);

    if (session) {
      (req as any).adminUser = session.username;
      next();
      return;
    }

    if (!auth.requireAdminForRules && auth.initialized) {
      (req as any).adminUser = 'open-mode';
      next();
      return;
    }

    res.status(401).json({
      error: auth.initialized
        ? '当前为只读模式，修改后台审图规则或引擎设置需要先解锁管理员权限。'
        : '后台规则库受管理员保护，请先点击右上角「管理员」完成首次口令初始化。',
      code: auth.initialized ? 'ADMIN_REQUIRED' : 'ADMIN_NOT_INITIALIZED',
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || '权限校验异常' });
  }
}
