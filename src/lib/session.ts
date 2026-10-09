import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { serverEnv } from './env.server';

export const SESSION_COOKIE = '__Host-ursa_session';
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface SessionPayload {
  wallet: string;
  sid: string;
  iat: number; // seconds
  exp: number; // seconds
}

const b64u = (b: Buffer) => b.toString('base64url');

function hmac(secret: string, data: string): Buffer {
  return createHmac('sha256', secret).update(data).digest();
}

/** Pure: sign a payload. Exported for tests. */
export function signSession(payload: SessionPayload, secret: string): string {
  const body = b64u(Buffer.from(JSON.stringify(payload), 'utf8'));
  return `${body}.${b64u(hmac(secret, body))}`;
}

/** Pure: verify token, constant-time. Returns null on any failure. */
export function verifySession(
  token: string | undefined | null,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): SessionPayload | null {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = hmac(secret, body);
  let given: Buffer;
  try {
    given = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let p: unknown;
  try {
    p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!p || typeof p !== 'object') return null;
  const s = p as Record<string, unknown>;
  if (typeof s.wallet !== 'string' || typeof s.sid !== 'string') return null;
  if (typeof s.iat !== 'number' || typeof s.exp !== 'number') return null;
  if (s.exp <= nowSec) return null;
  if (s.exp - s.iat > SESSION_MAX_AGE_SECONDS) return null;
  if (s.iat > nowSec + 60) return null; // clock-skew guard
  return { wallet: s.wallet, sid: s.sid, iat: s.iat, exp: s.exp };
}

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
    // no `domain`: required for the __Host- prefix
  };
}

async function jar() {
  const { cookies } = await import('next/headers');
  return cookies();
}

/** Create a session cookie for `wallet`. Caller persists `sid` to auth_sessions (later PR). */
export async function createSession(wallet: string, ttlSec = SESSION_MAX_AGE_SECONDS): Promise<SessionPayload> {
  const ttl = Math.min(Math.max(1, Math.floor(ttlSec)), SESSION_MAX_AGE_SECONDS);
  const iat = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { wallet, sid: randomUUID(), iat, exp: iat + ttl };
  const token = signSession(payload, serverEnv.sessionSecret());
  (await jar()).set(SESSION_COOKIE, token, cookieOptions(ttl));
  return payload;
}

export async function readSession(): Promise<SessionPayload | null> {
  const token = (await jar()).get(SESSION_COOKIE)?.value;
  return verifySession(token, serverEnv.sessionSecret());
}

export async function destroySession(): Promise<void> {
  (await jar()).set(SESSION_COOKIE, '', cookieOptions(0));
}

export class OriginError extends Error {
  status = 403;
  constructor(msg = 'Forbidden: bad origin') {
    super(msg);
    this.name = 'OriginError';
  }
}

/** Pure check, exported for tests. */
export function isAllowedOrigin(origin: string | null, allowed: string[], vercelEnv?: string): boolean {
  if (!origin) return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  const norm = `${u.protocol}//${u.host}`;
  if (norm !== origin.replace(/\/+$/, '')) return false;
  if (allowed.includes(norm)) return true;
  if (vercelEnv === 'preview' && u.protocol === 'https:' && /^[a-z0-9-]+\.vercel\.app$/i.test(u.host)) {
    return true;
  }
  return false;
}

/**
 * Throws OriginError unless the request's Origin (or Referer origin as fallback)
 * is in APP_ORIGINS, or a *.vercel.app host when VERCEL_ENV === 'preview'.
 */
export function assertSameOrigin(request: Request): void {
  let origin = request.headers.get('origin');
  if (!origin) {
    const ref = request.headers.get('referer');
    if (ref) {
      try {
        origin = new URL(ref).origin;
      } catch {
        origin = null;
      }
    }
  }
  if (!isAllowedOrigin(origin, serverEnv.appOrigins(), serverEnv.vercelEnv())) {
    throw new OriginError();
  }
}
