import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const admin = vi.hoisted(() => ({
  client: null as null | { rpc: (fn: string, args?: unknown) => Promise<{ data: unknown; error: unknown }> },
}));

vi.mock('./supabase', () => ({
  polarisAdminClient: () => admin.client,
}));

import {
  consumeDemoAiDailyCap,
  consumeDemoPdfAiLimit,
  consumeLeadRateLimit,
  consumeTenantVerifyLimit,
  resetDurableLimits,
} from './durable-limits';

beforeEach(() => {
  admin.client = null;
  resetDurableLimits();
});

afterEach(() => {
  vi.unstubAllEnvs();
  admin.client = null;
  resetDurableLimits();
});

describe('durable rate limits', () => {
  it('fails closed on Postgres RPC errors', async () => {
    admin.client = {
      rpc: async () => ({ data: null, error: { message: 'rpc failed' } }),
    };
    await expect(consumeDemoPdfAiLimit('203.0.113.10')).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
    await expect(consumeTenantVerifyLimit('ten_acme')).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
    await expect(consumeDemoAiDailyCap()).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
    await expect(consumeLeadRateLimit('203.0.113.10')).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
  });

  it('fails closed in production when the admin client is unconfigured', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    admin.client = null;
    await expect(consumeDemoPdfAiLimit('203.0.113.11')).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
    await expect(consumeTenantVerifyLimit('ten_acme')).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
    await expect(consumeDemoAiDailyCap()).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
    await expect(consumeLeadRateLimit('203.0.113.11')).resolves.toEqual({
      ok: false,
      retryAfterSec: 60,
      unavailable: true,
    });
  });

  it('keeps the in-memory fallback for non-production when Supabase is unconfigured', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    admin.client = null;
    await expect(consumeTenantVerifyLimit('ten_acme')).resolves.toEqual({ ok: true });
  });

  it('retries once on transient Supabase RPC errors in production and succeeds on recovery', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    let calls = 0;
    admin.client = {
      rpc: async () => {
        calls += 1;
        if (calls === 1) return { data: null, error: { message: 'transient timeout' } };
        return { data: { ok: true }, error: null };
      },
    };
    await expect(consumeDemoPdfAiLimit('203.0.113.12')).resolves.toEqual({ ok: true });
    expect(calls).toBe(2);
  });
});
