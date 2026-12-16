import 'server-only';
import { readSession } from '../session';
import { getSupabaseAdmin } from '../supabase-admin';
import { isDemoWallet } from '../demo';

/**
 * Server-only data access layer (work order rev2 D1).
 * Every owner-scoped DAL call resolves the wallet from the DB-backed session cookie,
 * never from anything the browser sends.
 */
export class DalError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 502 | 503, msg: string) {
    super(msg);
    this.name = 'DalError';
  }
}

export async function requireWallet(): Promise<string> {
  const s = await readSession();
  if (!s?.wallet) throw new DalError(401, 'Not signed in');
  // Demo sandbox wallets never reach the database.
  if (isDemoWallet(s.wallet)) throw new DalError(403, 'Demo mode does not use the database');
  return s.wallet;
}

export function db() {
  try {
    return getSupabaseAdmin();
  } catch {
    throw new DalError(503, 'Database not configured');
  }
}

/** Map a DalError / OriginError to an HTTP status, else 500. */
export function errorStatus(e: unknown): number {
  const s = (e as { status?: unknown })?.status;
  return typeof s === 'number' ? s : 500;
}
