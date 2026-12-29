import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const db = vi.hoisted(() => ({
  inserts: [] as unknown[],
  clients: 0,
  keys: [] as string[],
  urls: [] as string[],
  fail: false,
  id: '8d3c1c2a-4b5e-4f70-9a1b-2c3d4e5f6071',
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (url: string, key: string) => {
    db.clients += 1;
    db.urls.push(url);
    db.keys.push(key);
    return {
      rpc: async () => ({ data: { ok: true, retry_after_sec: 0 }, error: null }),
      from: (table: string) => ({
        insert: (row: unknown) => ({
          select: () => ({
            single: async () => {
              if (table !== 'polaris_pilot_requests' || db.fail) return { data: null, error: { code: 'fail' } };
              db.inserts.push(row);
              return { data: { id: db.id }, error: null };
            },
          }),
        }),
      }),
    };
  },
}));

import { POST } from './route';
import { resetDurableLimits } from '@/lib/polaris/durable-limits';
import { resetPilotRateLimit } from '@/lib/polaris/pilot-rate-limit';

const ENV_KEYS = [
  'APP_ORIGINS',
  'VERCEL_ENV',
  'VERCEL',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'RESEND_API_KEY',
  'POLARIS_PILOT_NOTIFY_EMAIL',
  'POLARIS_PILOT_FROM_EMAIL',
] as const;

const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

const valid = {
  work_email: 'ap@example.com',
  company: 'Northwind Goods',
  monthly_invoice_volume: '500-5,000',
  notes: 'Payment rail noted for the pilot.',
};

function post(body: unknown, headers: Record<string, string> = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  return POST(
    new Request('https://www.ursadefi.com/api/v1/polaris/pilot-requests', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://www.ursadefi.com',
        'user-agent': 'PilotTest',
        referer: 'https://www.ursadefi.com/products/polaris-one#pilot-request',
        ...headers,
      },
      body: payload,
    }),
  );
}

beforeEach(() => {
  resetPilotRateLimit();
  resetDurableLimits();
  db.inserts.length = 0;
  db.clients = 0;
  db.keys.length = 0;
  db.urls.length = 0;
  db.fail = false;
  process.env.APP_ORIGINS = 'https://www.ursadefi.com,https://ursadefi.com';
  process.env.VERCEL_ENV = 'production';
  delete process.env.VERCEL;
  process.env.SUPABASE_URL = 'https://project.supabase.co';
  process.env.SUPABASE_SECRET_KEY = 'test-secret-key';
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.POLARIS_PILOT_NOTIFY_EMAIL;
  delete process.env.POLARIS_PILOT_FROM_EMAIL;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('unexpected fetch');
    }),
  );
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetPilotRateLimit();
});

describe('POST /api/v1/polaris/pilot-requests', () => {
  it('saves a valid request and does not call fetch when email is unset', async () => {
    const response = await post(valid);
    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ ok: true, requestId: db.id });
    expect(db.clients).toBe(2);
    expect(db.urls).toEqual(['https://project.supabase.co', 'https://project.supabase.co']);
    expect(db.keys).toEqual(['test-secret-key', 'test-secret-key']);
    expect(db.inserts).toEqual([
      {
        work_email: 'ap@example.com',
        company: 'Northwind Goods',
        monthly_invoice_volume: '500-5,000',
        notes: 'Payment rail noted for the pilot.',
        source_path: '/products/polaris-one',
        user_agent: 'PilotTest',
      },
    ]);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(0);
  });

  it('accepts the service-role key when the secret key is unset', async () => {
    delete process.env.SUPABASE_SECRET_KEY;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role';
    const response = await post({ ...valid, monthly_invoice_volume: '<500', notes: '' });
    expect(response.status).toBe(201);
    expect(db.keys).toEqual(['test-service-role', 'test-service-role']);
    expect((db.inserts[0] as { notes: string | null }).notes).toBeNull();
    expect(vi.mocked(fetch).mock.calls).toHaveLength(0);
  });

  it('fails closed with 503 when storage is not configured', async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const response = await post(valid);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'Pilot request storage is not configured yet.' });
    expect(db.clients).toBe(0);
    expect(db.inserts).toHaveLength(0);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(0);
  });

  it('rejects a non-https storage URL without inserting', async () => {
    process.env.SUPABASE_URL = 'http://project.supabase.co';
    const response = await post(valid);
    expect(response.status).toBe(503);
    expect(db.clients).toBe(0);
  });

  it('does not claim success when the insert fails', async () => {
    db.fail = true;
    const response = await post(valid);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ error: 'Pilot request could not be saved.' });
    expect(db.inserts).toHaveLength(0);
  });

  it('rejects CR/LF and address injection before any insert', async () => {
    const bodies = [
      { ...valid, company: 'Northwind\r\nBcc: evil@example.com' },
      { ...valid, work_email: 'ap@example.com\nBcc: evil@example.com' },
      { ...valid, work_email: 'ap@example.com,other@example.com' },
      { ...valid, work_email: 'ap@example.com;other@example.com' },
      { ...valid, work_email: 'Ann <ap@example.com>' },
      { ...valid, monthly_invoice_volume: '5000' },
    ];
    for (const body of bodies) {
      resetPilotRateLimit();
      const response = await post(body);
      expect(response.status).toBe(422);
    }
    expect(db.inserts).toHaveLength(0);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(0);
  });

  it('drops a honeypot without persisting or emailing', async () => {
    const response = await post({ ...valid, website: 'https://spam.example' });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'Request could not be accepted.' });
    expect(db.inserts).toHaveLength(0);
    expect(db.clients).toBe(0);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(0);
  });

  it('requires a same-origin request', async () => {
    const missing = await post(valid, { origin: '', referer: '' });
    expect(missing.status).toBe(403);
    const evil = await post(valid, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    const referer = await post(valid, { origin: '', referer: 'https://ursadefi.com/products' });
    expect(referer.status).toBe(201);
    expect(db.inserts).toHaveLength(1);
  });

  it('fails closed when APP_ORIGINS is unset', async () => {
    delete process.env.APP_ORIGINS;
    const response = await post(valid);
    expect(response.status).toBe(503);
    expect(db.clients).toBe(0);
  });

  it('returns 429 with Retry-After after the per-IP limit', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await post({ ...valid, company: `Northwind ${i}` })).status).toBe(201);
    }
    const blocked = await post(valid);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    await expect(blocked.json()).resolves.toEqual({ error: 'Too many pilot requests. Try again later.' });
    expect(db.inserts).toHaveLength(5);
  });

  it('sends a mocked notification and still succeeds when that send fails', async () => {
    process.env.RESEND_API_KEY = 'test-resend-key';
    process.env.POLARIS_PILOT_NOTIFY_EMAIL = 'pilot-inbox@example.com';
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 });
      }),
    );
    const sent = await post(valid);
    expect(sent.status).toBe(201);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
    const headers = new Headers(calls[0].init.headers);
    expect(headers.get('authorization')).toBe('Bearer test-resend-key');
    const message = JSON.parse(String(calls[0].init.body)) as {
      from: string;
      to: string[];
      reply_to: string;
      text: string;
    };
    expect(message.from).toBe('Polaris One <noreply@ursadefi.com>');
    expect(message.to).toEqual(['pilot-inbox@example.com']);
    expect(message.reply_to).toBe('ap@example.com');
    expect(message.text).toContain(db.id);
    expect(JSON.stringify(message)).not.toContain('test-resend-key');

    calls.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 502 })),
    );
    const errors: unknown[][] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args);
    });
    const failed = await post({ ...valid, company: 'Second Goods' });
    expect(failed.status).toBe(201);
    expect(db.inserts).toHaveLength(2);
    expect(JSON.stringify(errors)).not.toContain('test-resend-key');
    expect(JSON.stringify(errors)).toContain('notify failed');
    spy.mockRestore();
  });

  it('rejects a body that is not JSON', async () => {
    const response = await post('{');
    expect(response.status).toBe(400);
    expect(db.clients).toBe(0);
  });
});
