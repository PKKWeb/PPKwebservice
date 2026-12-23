import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { EmployeeClassId } from '../src/types/crm.ts';
import { AppSecurityError } from './errors.ts';

export const SESSION_COOKIE_NAME = 'pinta_sid';
const DEFAULT_TTL_MS = 8 * 60 * 60 * 1000;
const REMEMBER_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REVOKED_SESSIONS = 10000;

export interface SessionTokenPayload {
  sid: string;
  employeeId: string;
  classId: EmployeeClassId;
  actorEmployeeId: string;
  actorClassId: EmployeeClassId;
  displayName: string;
  iat: number;
  exp: number;
}

const PROCESS_FALLBACK_SECRET = crypto.randomBytes(32);
let warnedMissingSecret = false;

function getSigningKey(): Buffer {
  const envSecret = process.env.AUTH_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!warnedMissingSecret && (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)) {
    warnedMissingSecret = true;
    console.warn(
      '[auth-session] AUTH_SESSION_SECRET is missing or shorter than 32 characters. Serverless instances will reject sessions signed by other instances (401 Unauthorized). Set AUTH_SESSION_SECRET (32+ random chars) in environment variables and redeploy.'
    );
  }
  return PROCESS_FALLBACK_SECRET;
}

const revokedSessionIds = new Set<string>();

export function revokeSessionId(sid: string): void {
  if (!sid) return;
  if (revokedSessionIds.size >= MAX_REVOKED_SESSIONS) {
    const first = revokedSessionIds.values().next().value;
    if (first) revokedSessionIds.delete(first);
  }
  revokedSessionIds.add(sid);
}

export function clearRevokedSessionsForTest(): void {
  revokedSessionIds.clear();
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signPayloadEncoded(encodedPayload: string): string {
  return crypto.createHmac('sha256', getSigningKey()).update(encodedPayload).digest('base64url');
}

export function createSignedSessionToken(
  input: Omit<SessionTokenPayload, 'sid' | 'iat' | 'exp'>,
  rememberSession = false,
  now = Date.now()
): { token: string; payload: SessionTokenPayload; maxAgeSeconds: number } {
  const ttlMs = rememberSession ? REMEMBER_TTL_MS : DEFAULT_TTL_MS;
  const payload: SessionTokenPayload = {
    sid: crypto.randomBytes(16).toString('hex'),
    employeeId: input.employeeId,
    classId: input.classId,
    actorEmployeeId: input.actorEmployeeId,
    actorClassId: input.actorClassId,
    displayName: input.displayName,
    iat: now,
    exp: now + ttlMs,
  };

  const encoded = toBase64Url(JSON.stringify(payload));
  const signature = signPayloadEncoded(encoded);
  return {
    token: `${encoded}.${signature}`,
    payload,
    maxAgeSeconds: Math.floor(ttlMs / 1000),
  };
}

export function verifySignedSessionToken(token: string, now = Date.now()): SessionTokenPayload | null {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = signPayloadEncoded(encodedPayload);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const rawJson = Buffer.from(encodedPayload, 'base64url').toString('utf8');
    const parsed = JSON.parse(rawJson) as Partial<SessionTokenPayload>;
    if (
      !parsed ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.employeeId !== 'string' ||
      typeof parsed.classId !== 'string' ||
      typeof parsed.actorEmployeeId !== 'string' ||
      typeof parsed.actorClassId !== 'string' ||
      typeof parsed.displayName !== 'string' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }

    if (parsed.exp <= now || revokedSessionIds.has(parsed.sid)) {
      return null;
    }

    return parsed as SessionTokenPayload;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return result;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const name = pair.slice(0, eqIndex).trim();
    const rawVal = pair.slice(eqIndex + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(rawVal);
    } catch {
      result[name] = rawVal;
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.toLowerCase().startsWith('https://')) {
    return true;
  }
  return false;
}

export function buildSessionCookieHeader(
  token: string,
  options: { isHttps: boolean; maxAgeSeconds: number }
): string {
  const attributes = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
  ];

  if (options.isHttps) {
    // AI Studio iframe / HTTPS production requires SameSite=None; Secure; Partitioned
    attributes.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    // Local plain HTTP dev (http://localhost:3000) cannot persist Secure cookies
    attributes.push('SameSite=Lax');
  }

  return attributes.join('; ');
}

export function buildClearSessionCookieHeader(options: { isHttps: boolean }): string {
  const attributes = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];

  if (options.isHttps) {
    attributes.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    attributes.push('SameSite=Lax');
  }

  return attributes.join('; ');
}

export function getAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host'].split(',')[0].trim()) ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');

  if (rawHost) {
    allowed.add(`${proto}://${rawHost}`.toLowerCase());
    allowed.add(`https://${rawHost}`.toLowerCase());
    allowed.add(`http://${rawHost}`.toLowerCase());
  }

  const addUrlOriginWithPair = (rawUrl: string | undefined) => {
    const trimmed = rawUrl?.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      allowed.add(parsed.origin.toLowerCase());
      if (parsed.hostname.startsWith('ais-dev-')) {
        const paired = new URL(parsed.origin);
        paired.hostname = parsed.hostname.replace(/^ais-dev-/, 'ais-pre-');
        allowed.add(paired.origin.toLowerCase());
      } else if (parsed.hostname.startsWith('ais-pre-')) {
        const paired = new URL(parsed.origin);
        paired.hostname = parsed.hostname.replace(/^ais-pre-/, 'ais-dev-');
        allowed.add(paired.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed URL
    }
  };

  addUrlOriginWithPair(process.env.APP_URL);
  addUrlOriginWithPair(process.env.SHARED_APP_URL);

  return allowed;
}

export function validateOriginAndCsrf(req: Request, _res: Response, next: NextFunction): void {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  const allowedOrigins = getAllowedOrigins(req);

  const checkOriginValue = (rawUrl: string): boolean => {
    try {
      const parsedOrigin = new URL(rawUrl).origin.toLowerCase();
      return allowedOrigins.has(parsedOrigin);
    } catch {
      return false;
    }
  };

  if (originHeader) {
    if (!checkOriginValue(originHeader)) {
      next(
        new AppSecurityError(
          403,
          'INVALID_ORIGIN',
          'Запит з неавторизованого джерела (Origin) відхилено.'
        )
      );
      return;
    }
  } else if (refererHeader) {
    if (!checkOriginValue(refererHeader)) {
      next(
        new AppSecurityError(
          403,
          'INVALID_REFERER',
          'Запит із неавторизованого Referer відхилено.'
        )
      );
      return;
    }
  }

  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const requestedWith = req.headers['x-requested-with'];
    if (requestedWith !== 'XMLHttpRequest') {
      next(
        new AppSecurityError(
          403,
          'CSRF_HEADER_REQUIRED',
          'Відсутній обов’язковий заголовок захисту CSRF.'
        )
      );
      return;
    }
  }

  next();
}

export function readBearerTokenFromHeader(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/);
  return match ? match[1] : null;
}

export function readSessionFromRequest(req: Request): SessionTokenPayload | null {
  const bearerToken = readBearerTokenFromHeader(req.headers.authorization);
  if (bearerToken) {
    const verified = verifySignedSessionToken(bearerToken);
    if (verified) return verified;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  return verifySignedSessionToken(rawToken);
}

export interface AuthenticatedRequest extends Request {
  authSession?: SessionTokenPayload;
}

export function requireAuthSession(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const session = readSessionFromRequest(req);
  if (!session) {
    next(
      new AppSecurityError(
        401,
        'UNAUTHORIZED',
        'Сесія відсутня або завершилася. Увійдіть у систему повторно.'
      )
    );
    return;
  }
  req.authSession = session;
  next();
}
