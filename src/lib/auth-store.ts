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

/** Client IP as set by Vercel's edge (first x-forwarded-for hop). */
export function clientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  const first = xff?.split(',')[0]?.trim();
  return first || request.headers.get('x-real-ip')?.trim() || 'unknown';
}
