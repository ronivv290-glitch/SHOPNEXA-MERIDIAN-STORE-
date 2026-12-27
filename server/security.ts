import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
let persistedFallbackSecret = '';

export function setPersistedFallbackSecret(secret: string): void {
  const cleaned = typeof secret === 'string' ? secret.trim() : '';
  if (cleaned.length >= 32) {
    persistedFallbackSecret = cleaned;
  }
}

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || persistedFallbackSecret || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export type AppTokenRole =
  | 'customer'
  | 'admin'
  | 'product_manager'
  | 'admin_mfa_pending'
  | 'admin_step_2'
  | 'admin_step_3'
  | 'admin_step_4'
  | 'admin_step_4_secret';

export interface TokenPayload {
  userId: number;
  email: string;
  role: AppTokenRole;
  jti?: string;
  challenge?: string;
  otpHash?: string;
  resendCount?: number;
  lastSentAt?: number;
  intent?: string;
  pwv?: string;
  exp: number;
}

export function hashChallengeOtp(jti: string, otp: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`otp:${jti}:${otp.trim()}`)
    .digest('hex');
}

export function verifyChallengeOtp(jti: string | undefined, otp: string, expectedHash: string | undefined): boolean {
  if (!jti || !expectedHash || !otp) return false;
  const candidateHex = hashChallengeOtp(jti, otp);
  const a = Buffer.from(candidateHex, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const revokedTokenDigests = new Map<string, number>();

export function revokeToken(token: string, expSeconds?: number): void {
  if (!token) return;
  const nowMs = Date.now();
  for (const [k, expMs] of revokedTokenDigests.entries()) {
    if (expMs <= nowMs) revokedTokenDigests.delete(k);
  }
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const fallbackExpMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  revokedTokenDigests.set(digest, expSeconds ? Math.max(nowMs + 60_000, expSeconds * 1000) : fallbackExpMs);
}

export function isTokenRevoked(token: string): boolean {
  if (!token) return false;
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const expMs = revokedTokenDigests.get(digest);
  if (!expMs) return false;
  if (expMs <= Date.now()) {
    revokedTokenDigests.delete(digest);
    return false;
  }
  return true;
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const data: TokenPayload = {
    ...payload,
    jti: payload.jti || crypto.randomBytes(12).toString('hex'),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  if (isTokenRevoked(token)) return null;
  const [encoded, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isValidSafeUrl(raw: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeString(val: unknown, maxLen = 2000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export const ADMIN_SESSION_TTL_SECONDS = 5 * 60 * 60; // 5 hours
export const ADMIN_COOKIE_NAME = 'shopnexa_admin_session';
export const PM_SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours
export const PM_COOKIE_NAME = 'shopnexa_pm_session';

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearAdminSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function setPmSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${PM_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${PM_SESSION_TTL_SECONDS}`,
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearPmSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${PM_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function isCookieMutationAuthorized(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if (req.headers['x-requested-with']) return true;
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost) && originHost === expectedHost;
  } catch {
    return false;
  }
}

export interface AuthenticatedRequest extends Request {
  auth?: TokenPayload;
  rawToken?: string;
  authSource?: 'header' | 'cookie';
}

export function attachOptionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) {
      const verified = verifyToken(token);
      if (verified) {
        req.auth = verified;
        req.rawToken = token;
        req.authSource = 'header';
        next();
        return;
      }
    }
    // Empty or stale Bearer token — fall through to check HttpOnly session cookies
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[ADMIN_COOKIE_NAME];
  if (cookieToken) {
    const verified = verifyToken(cookieToken);
    if (verified && verified.role === 'admin') {
      req.auth = verified;
      req.rawToken = cookieToken;
      req.authSource = 'cookie';
      next();
      return;
    }
  }
  const pmCookieToken = cookies[PM_COOKIE_NAME];
  if (pmCookieToken) {
    const verifiedPm = verifyToken(pmCookieToken);
    if (verifiedPm && verifiedPm.role === 'product_manager') {
      req.auth = verifiedPm;
      req.rawToken = pmCookieToken;
      req.authSource = 'cookie';
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || (req.auth.role !== 'customer' && req.auth.role !== 'admin')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ error: 'Cross-origin mutation blocked' });
    return;
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  if (req.authSource === 'cookie' && !isCookieMutationAuthorized(req)) {
    res.status(403).json({ error: 'Cross-origin mutation blocked' });
    return;
  }
  next();
}

