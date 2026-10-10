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

/** Create a session cookie for `wallet` with a fresh random sid. Caller persists `sid` to auth_sessions. */
export async function createSession(wallet: string, ttlSec = SESSION_MAX_AGE_SECONDS): Promise<SessionPayload> {
  const ttl = Math.min(Math.max(1, Math.floor(ttlSec)), SESSION_MAX_AGE_SECONDS);
  const iat = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { wallet, sid: randomUUID(), iat, exp: iat + ttl };
  const token = signSession(payload, serverEnv.sessionSecret());
  (await jar()).set(SESSION_COOKIE, token, cookieOptions(ttl));
  return payload;
}

/** Cookie-only check (signature + expiry). Does NOT consult auth_sessions; prefer readSession. */
export async function readSessionCookie(): Promise<SessionPayload | null> {
  const token = (await jar()).get(SESSION_COOKIE)?.value;
  return verifySession(token, serverEnv.sessionSecret());
}

/**
 * Verified session: valid signed cookie AND an auth_sessions row that is not revoked
 * and not expired (SuperGrok F1). Fails closed: any store error returns null.
 */
export async function readSession(): Promise<SessionPayload | null> {
  const p = await readSessionCookie();
  if (!p) return null;
  try {
    const { isSessionActive } = await import('./auth-store');
    return (await isSessionActive(p.sid, p.wallet)) ? p : null;
  } catch {
    return null;
  }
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

/** This project's own Vercel deployment hostnames (preview + branch URLs). */
export const PREVIEW_HOST_RE = /^ursadefi-v1-[a-z0-9-]+-james-huckabees-projects\.vercel\.app$/i;

/** Pure check, exported for tests. `previewHosts` = VERCEL_URL / VERCEL_BRANCH_URL hostnames. */
export function isAllowedOrigin(
  origin: string | null,
  allowed: string[],
  vercelEnv?: string,
  previewHosts: string[] = [],
): boolean {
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
  // SuperGrok F2: on Preview, only this project's own deployment URLs (not any *.vercel.app).
  if (vercelEnv === 'preview' && u.protocol === 'https:') {
    const host = u.host.toLowerCase();
    if (PREVIEW_HOST_RE.test(host)) return true;
    if (previewHosts.some((h) => h && h.toLowerCase() === host)) return true;
  }
  return false;
}

/**
 * Throws OriginError unless the request's Origin (or Referer origin as fallback)
 * is in APP_ORIGINS, or (VERCEL_ENV === 'preview' only) this project's own deployment host.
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
  if (!isAllowedOrigin(origin, serverEnv.appOrigins(), serverEnv.vercelEnv(), serverEnv.vercelHosts())) {
    throw new OriginError();
  }
}

// ---- Xaman sign-in nonce cookie (binds a payload uuid to this browser) ----
export const XAMAN_NONCE_COOKIE = '__Host-ursa_xaman';
export const XAMAN_NONCE_TTL_SECONDS = 5 * 60;

export interface NoncePayload {
  uuid: string;
  id: string; // random identifier also set as the payload's custom_meta.identifier
  exp: number;
}

function signTyped(kind: string, obj: object, secret: string): string {
  const body = b64u(Buffer.from(JSON.stringify(obj), 'utf8'));
  return `${body}.${b64u(hmac(secret, `${kind}:${body}`))}`;
}

export function signNonce(p: NoncePayload, secret: string): string {
  return signTyped('xaman-nonce', p, secret);
}

export function verifyNonce(
  token: string | undefined | null,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): NoncePayload | null {
  if (!token || typeof token !== 'string' || token.length > 1024) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = hmac(secret, `xaman-nonce:${body}`);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const o = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof o?.uuid !== 'string' || typeof o?.id !== 'string' || typeof o?.exp !== 'number') return null;
    if (o.exp <= nowSec || o.exp > nowSec + XAMAN_NONCE_TTL_SECONDS + 60) return null;
    return { uuid: o.uuid, id: o.id, exp: o.exp };
  } catch {
    return null;
  }
}

export async function setNonceCookie(uuid: string, id: string): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + XAMAN_NONCE_TTL_SECONDS;
  (await jar()).set(XAMAN_NONCE_COOKIE, signNonce({ uuid, id, exp }, serverEnv.sessionSecret()), {
    ...cookieOptions(XAMAN_NONCE_TTL_SECONDS),
    sameSite: 'strict' as const,
  });
}

export async function readNonceCookie(): Promise<NoncePayload | null> {
  return verifyNonce((await jar()).get(XAMAN_NONCE_COOKIE)?.value, serverEnv.sessionSecret());
}

export async function clearNonceCookie(): Promise<void> {
  (await jar()).set(XAMAN_NONCE_COOKIE, '', cookieOptions(0));
}
