import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));

let rows: { key: string; created_at: string }[] = [];
let broken = false;
function q() {
  const f: ((r: any) => boolean)[] = [];
  let ins: any = null;
  const api: any = {
    select: () => api,
    insert: (p: any) => ((ins = p), api),
    eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), api),
    gte: (k: string, v: string) => (f.push((r) => r[k] >= v), api),
    then: (res: any, rej: any) => {
      if (broken) return Promise.resolve({ data: null, count: null, error: { code: 'XX000', message: 'down' } }).then(res, rej);
      if (ins) {
        rows.push({ key: ins.key, created_at: new Date().toISOString() });
        return Promise.resolve({ error: null }).then(res, rej);
      }
      return Promise.resolve({ count: rows.filter((r) => f.every((g) => g(r))).length, error: null }).then(res, rej);
    },
  };
  return api;
}
vi.mock('../supabase-admin', () => ({ getSupabaseAdmin: () => ({ from: () => q() }) }));

import { consumeAttempt, PAY_VIEW_LIMIT, PAY_VIEW_PREFIX, RATE_LIMIT, AuthStoreUnavailable } from '../auth-store';

beforeEach(() => {
  rows = [];
  broken = false;
});

describe('pay-view limiter', () => {
  it('60 per 10 min per IP, then a 10-min lockout; own prefix', async () => {
    expect(PAY_VIEW_LIMIT).toEqual({ max: 60, windowSec: 600, lockoutSec: 600 });
    expect(PAY_VIEW_PREFIX).toBe('payview:');
    const key = `${PAY_VIEW_PREFIX}1.2.3.4`;
    for (let i = 0; i < 60; i++) expect((await consumeAttempt(key, PAY_VIEW_LIMIT)).ok).toBe(true);
    expect(await consumeAttempt(key, PAY_VIEW_LIMIT)).toEqual({ ok: false, retryAfterSec: 600 });
    expect(await consumeAttempt(key, PAY_VIEW_LIMIT)).toEqual({ ok: false, retryAfterSec: 600 });
    // separate from the sign-in/pay limiter keys
    expect((await consumeAttempt('pay-invoice:1.2.3.4:INV-1')).ok).toBe(true);
  });
  it('default limiter unchanged (10 / 10 min, 30-min lockout)', async () => {
    expect(RATE_LIMIT).toEqual({ max: 10, windowSec: 600, lockoutSec: 1800 });
    for (let i = 0; i < 10; i++) await consumeAttempt('k');
    expect(await consumeAttempt('k')).toEqual({ ok: false, retryAfterSec: 1800 });
  });
  it('fails closed when the store is down', async () => {
    broken = true;
    await expect(consumeAttempt(`${PAY_VIEW_PREFIX}x`, PAY_VIEW_LIMIT)).rejects.toBeInstanceOf(AuthStoreUnavailable);
  });
});
