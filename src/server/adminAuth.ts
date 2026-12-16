import crypto from 'crypto';

/**
 * 管理员鉴权（V2.0.0）
 * - 管理员口令来自环境变量 ADMIN_PASSWORD；未配置时管理后台整体不可用。
 * - 登录成功后签发带有效期的 HMAC 令牌（无状态，服务重启后需重新登录，除非固定 ADMIN_TOKEN_SECRET）。
 * - 登录失败次数按 IP 限流，防止暴力破解。
 */

export const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_WINDOW_MS = 10 * 60 * 1000;

let generatedSecret: string | null = null;

function getSecret(): string {
  const fromEnv = process.env.ADMIN_TOKEN_SECRET;
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  if (!generatedSecret) generatedSecret = crypto.randomBytes(32).toString('hex');
  return generatedSecret;
}

function sha256(input: string): Buffer {
  return crypto.createHash('sha256').update(input).digest();
}

export function isAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length > 0);
}

export function verifyAdminPassword(input: unknown): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof input !== 'string') return false;
  // 先做摘要再比较，保证定长并避免时序差异
  return crypto.timingSafeEqual(sha256(input), sha256(expected));
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
}

export function issueAdminToken(now: number = Date.now()): { token: string; expiresAt: number } {
  const expiresAt = now + ADMIN_TOKEN_TTL_MS;
  const payload = `admin.${expiresAt}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

export function verifyAdminToken(token: unknown, now: number = Date.now()): boolean {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;
  const expiresAt = Number(parts[1]);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return false;
  const expected = sign(`${parts[0]}.${parts[1]}`);
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function extractBearerToken(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1] : null;
}

const failedAttempts = new Map<string, { count: number; firstAt: number }>();

export function isLoginLocked(key: string, now: number = Date.now()): boolean {
  const rec = failedAttempts.get(key);
  if (!rec) return false;
  if (now - rec.firstAt > LOCK_WINDOW_MS) {
    failedAttempts.delete(key);
    return false;
  }
  return rec.count >= MAX_FAILED_ATTEMPTS;
}

export function recordLoginFailure(key: string, now: number = Date.now()): void {
  const rec = failedAttempts.get(key);
  if (!rec || now - rec.firstAt > LOCK_WINDOW_MS) {
    failedAttempts.set(key, { count: 1, firstAt: now });
  } else {
    rec.count += 1;
  }
}

export function clearLoginFailures(key: string): void {
  failedAttempts.delete(key);
}
