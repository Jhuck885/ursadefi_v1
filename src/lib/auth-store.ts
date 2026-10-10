import 'server-only';
import { getSupabaseAdmin } from './supabase-admin';

/**
 * auth_sessions / auth_attempts access (supabase/migrations/0001_auth.sql).
 * Every failure (missing tables, missing env, network) throws AuthStoreUnavailable so
 * routes fail closed with 503 instead of silently skipping checks.
 */
export class AuthStoreUnavailable extends Error {
  status = 503;
  constructor(detail = 'auth store unavailable') {
    super(`[auth-store] ${detail}`);
    this.name = 'AuthStoreUnavailable';
  }
}

function db() {
  try {
    return getSupabaseAdmin();
  } catch {
    throw new AuthStoreUnavailable('not configured');
  }
}

function fail(error: { code?: string; message?: string } | null): never {
  const missing = error?.code === '42P01' || error?.code === 'PGRST205';
  throw new AuthStoreUnavailable(missing ? 'auth tables missing (apply 0001_auth.sql)' : 'query failed');
}

export async function isSessionActive(sid: string, wallet: string): Promise<boolean> {
  const { data, error } = await db()
    .from('auth_sessions')
    .select('sid, wallet, expires_at, revoked_at')
    .eq('sid', sid)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return false;
  if (data.wallet !== wallet) return false;
  if (data.revoked_at) return false;
  return new Date(data.expires_at).getTime() > Date.now();
}

export async function insertSession(sid: string, wallet: string, expSec: number): Promise<void> {
  const { error } = await db()
    .from('auth_sessions')
    .insert({ sid, wallet, expires_at: new Date(expSec * 1000).toISOString() });
  if (error) fail(error);
}

export async function revokeSession(sid: string): Promise<void> {
  const { error } = await db()
    .from('auth_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('sid', sid)
    .is('revoked_at', null);
  if (error) fail(error);
}

/**
 * Marks a Xaman sign-in uuid as used. Returns true only the first time
 * (insert ... on conflict do nothing); a replayed uuid returns false.
 */
export async function claimSigninUuid(uuid: string): Promise<boolean> {
  const { data, error } = await db()
    .from('used_signin_uuids')
    .upsert({ uuid }, { onConflict: 'uuid', ignoreDuplicates: true })
    .select('uuid');
  if (error) fail(error);
  return Array.isArray(data) && data.length === 1;
}

/** True if `key` was recorded within the last `sinceSec` seconds (generic marker over auth_attempts). */
export async function hasRecentKey(key: string, sinceSec: number): Promise<boolean> {
  return (await countSince(key, sinceSec)) > 0;
}

/** Record a marker row for `key` (auth_attempts). */
export async function markKey(key: string): Promise<void> {
  await record(key);
}

export const RATE_LIMIT = { max: 10, windowSec: 10 * 60, lockoutSec: 30 * 60 };

async function countSince(key: string, sinceSec: number): Promise<number> {
  const { count, error } = await db()
    .from('auth_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('key', key)
    .gte('created_at', new Date(Date.now() - sinceSec * 1000).toISOString());
  if (error) fail(error);
  return count ?? 0;
}

async function record(key: string): Promise<void> {
  const { error } = await db().from('auth_attempts').insert({ key });
  if (error) fail(error);
}

/**
 * Postgres-backed rate limit: max N attempts per window per key; exceeding it writes a
 * lock row that blocks the key for lockoutSec. Returns { ok, retryAfterSec }.
 */
export async function consumeAttempt(key: string): Promise<{ ok: boolean; retryAfterSec: number }> {
  if ((await countSince(`lock:${key}`, RATE_LIMIT.lockoutSec)) > 0) {
    return { ok: false, retryAfterSec: RATE_LIMIT.lockoutSec };
  }
  if ((await countSince(key, RATE_LIMIT.windowSec)) >= RATE_LIMIT.max) {
    await record(`lock:${key}`);
    return { ok: false, retryAfterSec: RATE_LIMIT.lockoutSec };
  }
  await record(key);
  return { ok: true, retryAfterSec: 0 };
}

/**
 * Client IP for rate limiting. Prefers x-vercel-forwarded-for (set by Vercel's edge, not
 * spoofable). On Vercel, x-forwarded-for is also overwritten by the edge and used as a
 * fallback. Off Vercel, forwarding headers are untrusted, so everything shares 'unknown'.
 */
export function clientIp(request: Request, onVercel: boolean = !!process.env.VERCEL): string {
  const first = (h: string | null) => h?.split(',')[0]?.trim() || '';
  const vercel = first(request.headers.get('x-vercel-forwarded-for'));
  if (vercel) return vercel;
  if (onVercel) return first(request.headers.get('x-forwarded-for')) || 'unknown';
  return 'unknown';
}
