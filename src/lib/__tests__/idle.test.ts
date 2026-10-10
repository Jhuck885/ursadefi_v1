import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));

type Row = Record<string, any>;
let sessions: Row[] = [];
let noLastSeenCol = false;
const updates: Row[] = [];
function q() {
  const f: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'update' = 'select';
  let payload: Row = {};
  let cols = '';
  let wantRows = false;
  const exec = () => {
    if (noLastSeenCol && op === 'select' && cols.includes('last_seen_at'))
      return { data: null, error: { code: '42703', message: 'column does not exist' } };
    const rows = sessions.filter((r) => f.every((g) => g(r)));
    if (op === 'update') {
      rows.forEach((r) => Object.assign(r, payload));
      updates.push(payload);
      return { data: wantRows ? rows.map((r) => ({ sid: r.sid })) : null, error: null };
    }
    return { data: rows, error: null };
  };
  const api: any = {
    select: (c = '*') => (op === 'select' ? (cols = c) : (wantRows = true), api),
    update: (p: Row) => ((op = 'update'), (payload = p), api),
    eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), api),
    is: (k: string, v: unknown) => (f.push((r) => (r[k] ?? null) === v), api),
    maybeSingle: async () => {
      const r = exec();
      return { data: r.error ? null : (r.data as Row[])[0] ?? null, error: r.error };
    },
    then: (res: any, rej: any) => Promise.resolve(exec()).then(res, rej),
  };
  return api;
}
vi.mock('../supabase-admin', () => ({ getSupabaseAdmin: () => ({ from: () => q() }) }));

import { isSessionActive, revokeAllSessions, IDLE_TIMEOUT_SEC } from '../auth-store';

const W = 'rWALLETxxxxxxxxxxxxxxxxxxxxxxxxxx';
const now = Date.parse('2026-10-09T22:00:00Z');
const iso = (msAgo: number) => new Date(now - msAgo).toISOString();
const future = new Date(now + 86_400_000).toISOString();

beforeEach(() => {
  noLastSeenCol = false;
  updates.length = 0;
  sessions = [
    { sid: 's1', wallet: W, expires_at: future, revoked_at: null, created_at: iso(3_600_000), last_seen_at: iso(5 * 60_000) },
    { sid: 's2', wallet: W, expires_at: future, revoked_at: null, created_at: iso(3_600_000), last_seen_at: iso(31 * 60_000) },
    { sid: 's3', wallet: 'rOTHER', expires_at: future, revoked_at: null, created_at: iso(0), last_seen_at: iso(0) },
  ];
});

describe('R2 idle timeout', () => {
  it('active within 30 min, and slides last_seen_at', async () => {
    expect(await isSessionActive('s1', W, now)).toBe(true);
    expect(sessions[0].last_seen_at).toBe(new Date(now).toISOString());
  });
  it('idle > 30 min is rejected and revoked', async () => {
    expect(IDLE_TIMEOUT_SEC).toBe(1800);
    expect(await isSessionActive('s2', W, now)).toBe(false);
    expect(sessions[1].revoked_at).toBeTruthy();
    expect(await isSessionActive('s2', W, now)).toBe(false);
  });
  it('does not write when touched < 60s ago', async () => {
    sessions[0].last_seen_at = iso(10_000);
    expect(await isSessionActive('s1', W, now)).toBe(true);
    expect(updates).toHaveLength(0);
  });
  it('falls back to absolute expiry when 0004 is not applied', async () => {
    noLastSeenCol = true;
    expect(await isSessionActive('s2', W, now)).toBe(true);
  });
});

describe('log out everywhere', () => {
  it('revokes every live session for the wallet only', async () => {
    expect(await revokeAllSessions(W)).toBe(2);
    expect(sessions[0].revoked_at && sessions[1].revoked_at).toBeTruthy();
    expect(sessions[2].revoked_at).toBeNull();
    expect(await isSessionActive('s1', W, now)).toBe(false);
  });
});
