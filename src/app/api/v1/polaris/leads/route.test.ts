import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const db = vi.hoisted(() => ({
  upserts: [] as unknown[],
  lookups: [] as { jti: string; session_scope: string }[],
  receipts: new Map<string, { jti: string; session_scope: string; verdict: string }>(),
  rpcCalls: [] as unknown[],
  rpcFail: false,
  rpcLimited: false,
  clients: 0,
  failUpsert: false,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => {
    db.clients += 1;
    return {
      rpc: async (fn: string, args: unknown) => {
        db.rpcCalls.push({ fn, args });
        if (db.rpcFail) return { data: null, error: { code: 'rpc' } };
        if (db.rpcLimited) return { data: { ok: false, retry_after_sec: 42 }, error: null };
        return { data: { ok: true, retry_after_sec: 0 }, error: null };
      },
      from: (table: string) => {
        if (table === 'polaris_demo_receipts') {
          const filters: { jti?: string; session_scope?: string } = {};
          const chain = {
            select: () => chain,
            eq: (column: string, value: string) => {
              if (column === 'jti') filters.jti = value;
              if (column === 'session_scope') filters.session_scope = value;
              return chain;
            },
            maybeSingle: async () => {
              db.lookups.push({ jti: filters.jti ?? '', session_scope: filters.session_scope ?? '' });
              const row = [...db.receipts.values()].find(
                (item) => item.jti === filters.jti && item.session_scope === filters.session_scope,
              );
              return { data: row ? { jti: row.jti, verdict: row.verdict } : null, error: null };
            },
          };
          return chain;
        }
        return {
          upsert: async (row: unknown) => {
            if (table !== 'polaris_leads' || db.failUpsert) return { error: { code: 'fail' } };
            db.upserts.push(row);
            return { error: null };
          },
        };
      },
    };
  },
}));

import { POST } from './route';
import { POLARIS_SCHEMA_VERSION } from '@/lib/polaris/changelog';
import { resetDurableLimits } from '@/lib/polaris/durable-limits';
import { polarisOpenApiSha256 } from '@/lib/polaris/openapi-hash';

const ENV_KEYS = [
  'APP_ORIGINS',
  'VERCEL_ENV',
  'VERCEL',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
] as const;

const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const HASH = polarisOpenApiSha256();

const valid = { work_email: 'AP@Example.COM' };

function expectPolarisHeaders(response: Response) {
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('x-polaris-schema-version')).toBe(POLARIS_SCHEMA_VERSION);
  expect(response.headers.get('x-polaris-openapi-hash')).toBe(HASH);
}

function post(body: unknown, headers: Record<string, string> = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return POST(
    new Request('https://www.ursadefi.com/api/v1/polaris/leads', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://www.ursadefi.com',
        'user-agent': 'LeadTest',
        ...headers,
      },
      body: payload,
    }),
  );
}

beforeEach(() => {
  resetDurableLimits();
  db.upserts.length = 0;
  db.lookups.length = 0;
  db.receipts.clear();
  db.rpcCalls.length = 0;
  db.rpcFail = false;
  db.rpcLimited = false;
  db.clients = 0;
  db.failUpsert = false;
  process.env.APP_ORIGINS = 'https://www.ursadefi.com,https://ursadefi.com';
  process.env.VERCEL_ENV = 'production';
  process.env.VERCEL = '1';
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'test-secret-key';
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetDurableLimits();
});

describe('POST /api/v1/polaris/leads', () => {
  it('saves a lowercased email and returns a constant 200 with no PII', async () => {
    const response = await post(valid, { 'x-vercel-forwarded-for': '203.0.113.20' });
    expect(response.status).toBe(200);
    expectPolarisHeaders(response);
    const body = await response.json();
    expect(body).toEqual({ ok: true });
    expect(JSON.stringify(body)).not.toContain('example.com');
    expect(db.upserts).toEqual([
      {
        work_email: 'ap@example.com',
        email_domain: 'example.com',
        receipt_jti: null,
        verdict: null,
        source: 'verdict',
        source_path: '/products/polaris-one',
        user_agent: 'LeadTest',
      },
    ]);
    expect(db.rpcCalls[0]).toEqual({
      fn: 'polaris_consume_rate_limit',
      args: { p_bucket: 'lead:203.0.113.20', p_max: 5, p_window_seconds: 600 },
    });
  });

  it('returns the same 200 for a duplicate work_email', async () => {
    expect((await post(valid)).status).toBe(200);
    const duplicate = await post({ work_email: 'ap@example.com' });
    expect(duplicate.status).toBe(200);
    await expect(duplicate.json()).resolves.toEqual({ ok: true });
    expect(db.upserts).toHaveLength(2);
  });

  it('drops a honeypot with 200 and no insert', async () => {
    const response = await post({ ...valid, website: 'https://spam.example' });
    expect(response.status).toBe(200);
    expectPolarisHeaders(response);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(db.upserts).toHaveLength(0);
    expect(db.lookups).toHaveLength(0);
  });

  it('rejects unexpected fields including source_path, user_agent, and verdict', async () => {
    for (const extra of [{ source_path: '/tmp' }, { user_agent: 'Bot' }, { verdict: 'PASS' }]) {
      const response = await post({ ...valid, ...extra });
      expect(response.status).toBe(422);
      expectPolarisHeaders(response);
    }
    expect(db.upserts).toHaveLength(0);
  });

  it('returns 413 with schema headers when Content-Length or body exceeds 4096', async () => {
    const oversizedHeader = await POST(
      new Request('https://www.ursadefi.com/api/v1/polaris/leads', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://www.ursadefi.com',
          'content-length': '4097',
        },
        body: JSON.stringify(valid),
      }),
    );
    expect(oversizedHeader.status).toBe(413);
    expectPolarisHeaders(oversizedHeader);

    const oversizedBody = await post(`{"work_email":"${'a'.repeat(4100)}@example.com"}`);
    expect(oversizedBody.status).toBe(413);
    expectPolarisHeaders(oversizedBody);
    expect(db.upserts).toHaveLength(0);
  });

  it('fails closed on origin errors', async () => {
    const missing = await post(valid, { origin: '', referer: '' });
    expect(missing.status).toBe(403);
    expectPolarisHeaders(missing);
    const evil = await post(valid, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    delete process.env.APP_ORIGINS;
    const unset = await post(valid);
    expect(unset.status).toBe(503);
    expectPolarisHeaders(unset);
    expect(db.upserts).toHaveLength(0);
  });

  it('fails closed with 503 on RPC error or a missing client in production', async () => {
    db.rpcFail = true;
    const rpc = await post(valid);
    expect(rpc.status).toBe(503);
    expectPolarisHeaders(rpc);

    db.rpcFail = false;
    vi.stubEnv('NODE_ENV', 'production');
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    const missing = await post(valid);
    expect(missing.status).toBe(503);
    expectPolarisHeaders(missing);
    expect(db.upserts).toHaveLength(0);
  });

  it('returns 429 with Retry-After when the durable limit is exceeded', async () => {
    db.rpcLimited = true;
    const blocked = await post(valid);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('42');
    expectPolarisHeaders(blocked);
    expect(db.upserts).toHaveLength(0);
  });

  it('attaches receipt_jti and verdict only for a matching demo session', async () => {
    db.receipts.set('match', { jti: 'jti_sessionmatch01', session_scope: 'ten_demo:session_alpha_1', verdict: 'FAIL' });
    db.receipts.set('other', { jti: 'jti_othersession1', session_scope: 'ten_demo:session_beta_99', verdict: 'PASS' });

    const matched = await post(
      { work_email: 'one@example.com', receipt_jti: 'jti_sessionmatch01', source: 'verdict' },
      { 'x-polaris-demo-session': 'session_alpha_1' },
    );
    expect(matched.status).toBe(200);
    expect(db.lookups[0]).toEqual({ jti: 'jti_sessionmatch01', session_scope: 'ten_demo:session_alpha_1' });
    expect(db.upserts[0]).toMatchObject({ receipt_jti: 'jti_sessionmatch01', verdict: 'FAIL' });

    const mismatched = await post(
      { work_email: 'two@example.com', receipt_jti: 'jti_othersession1' },
      { 'x-polaris-demo-session': 'session_alpha_1' },
    );
    expect(mismatched.status).toBe(200);
    expect(db.upserts[1]).toMatchObject({ receipt_jti: null, verdict: null });

    const missingSession = await post({ work_email: 'three@example.com', receipt_jti: 'jti_sessionmatch01' });
    expect(missingSession.status).toBe(200);
    expect(db.upserts[2]).toMatchObject({ receipt_jti: null, verdict: null });

    const invalid = await post(
      { work_email: 'four@example.com', receipt_jti: 'jti with space' },
      { 'x-polaris-demo-session': 'session_alpha_1' },
    );
    expect(invalid.status).toBe(200);
    expect(db.upserts[3]).toMatchObject({ receipt_jti: null, verdict: null });
    expect(db.lookups).toHaveLength(2);
  });

  it('does not log PII when persistence fails', async () => {
    db.failUpsert = true;
    const errors: unknown[][] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    const response = await post(valid);
    expect(response.status).toBe(503);
    expect(JSON.stringify(errors)).not.toContain('example.com');
    expect(JSON.stringify(await response.json())).not.toContain('ap@');
    spy.mockRestore();
  });
});
