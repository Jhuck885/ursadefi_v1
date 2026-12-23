import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  tenants: new Map<string, { tenant_id: string; status: string }>(),
  webhooks: [] as Row[],
  deliveries: [] as Row[],
  missing: false,
  queries: [] as string[],
  limits: new Map<string, number>(),
}));

vi.mock('@/lib/polaris/supabase', () => ({
  polarisAdminClient: () => {
    if (db.missing) return null;
    const matches = (row: Row, filters: Array<(row: Row) => boolean>) => filters.every((fn) => fn(row));
    return {
      from: (table: string) => {
        db.queries.push(table);
        const filters: Array<(row: Row) => boolean> = [];
        const chain: Record<string, unknown> = {};
        const rows = () => {
          if (table === 'polaris_tenants') return [...db.tenants.values()] as Row[];
          if (table === 'polaris_sync_webhooks') return db.webhooks;
          if (table === 'polaris_sync_deliveries') return db.deliveries;
          return [];
        };
        chain.select = () => chain;
        chain.insert = (value: Row) => {
          if (table === 'polaris_sync_deliveries') db.deliveries.push({ id: value.id ?? crypto.randomUUID(), ...value });
          return chain;
        };
        chain.update = (patch: Row) => {
          chain._patch = patch;
          return chain;
        };
        chain.eq = (column: string, value: unknown) => {
          filters.push((row) => row[column] === value);
          return chain;
        };
        chain.is = (column: string, value: unknown) => {
          filters.push((row) => row[column] === value);
          return chain;
        };
        chain.lte = () => chain;
        chain.order = () => chain;
        chain.limit = () => chain;
        chain.maybeSingle = async () => {
          const found = rows().find((row) => matches(row, filters)) ?? null;
          if (chain._patch && found) Object.assign(found, chain._patch);
          return { data: found, error: null };
        };
        chain.single = chain.maybeSingle;
        chain.then = (resolve: (value: { data: Row[]; error: null }) => void) => {
          const data = rows().filter((row) => matches(row, filters));
          if (chain._patch) data.forEach((row) => Object.assign(row, chain._patch as Row));
          resolve({ data, error: null });
        };
        return chain;
      },
      rpc: async (fn: string, args: Record<string, unknown>) => {
        if (fn === 'polaris_consume_rate_limit') {
          const bucket = String(args.p_bucket);
          const max = Number(args.p_max);
          const next = (db.limits.get(bucket) ?? 0) + 1;
          db.limits.set(bucket, next);
          return { data: { ok: next <= max, retry_after_sec: next <= max ? 0 : 60 }, error: null };
        }
        if (fn === 'polaris_sync_create_webhook') {
          const tenant = db.tenants.get(String(args.p_tenant_id));
          if (!tenant || tenant.status !== 'active') return { data: { result: 'tenant_not_provisioned' }, error: null };
          const owned = db.webhooks.filter((row) => row.tenant_id === args.p_tenant_id && row.deleted_at == null);
          if (owned.length >= 20) return { data: { result: 'limit_total' }, error: null };
          if (owned.filter((row) => row.status === 'active').length >= 5) return { data: { result: 'limit_active' }, error: null };
          const row = {
            id: args.p_id,
            tenant_id: args.p_tenant_id,
            url: args.p_url,
            description: args.p_description,
            events: args.p_events,
            pinned_schema_version: args.p_pinned_schema_version,
            status: 'active',
            secret_ciphertext: args.p_secret_ciphertext,
            secret_version: 1,
            consecutive_failures: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            deleted_at: null,
          };
          db.webhooks.push(row);
          return { data: { result: 'created', webhook: row }, error: null };
        }
        if (fn === 'polaris_sync_set_webhook_status') {
          const row = db.webhooks.find((item) => item.id === args.p_id && item.tenant_id === args.p_tenant_id && item.deleted_at == null);
          if (!row) return { data: { result: 'not_found' }, error: null };
          row.status = args.p_status;
          return { data: { result: 'updated' }, error: null };
        }
        return { data: null, error: { message: 'unknown rpc' } };
      },
    };
  },
}));

vi.mock('@/lib/polaris/sync-deliver', () => ({
  deliverPingInline: async ({ webhook }: { webhook: { id: string } }) => ({
    delivery: { id: '33333333-3333-3333-3333-333333333333', webhook_id: webhook.id },
    result: 'delivered',
  }),
}));

vi.mock('@/lib/polaris/sync-ssrf', async () => {
  const actual = await vi.importActual<typeof import('@/lib/polaris/sync-ssrf')>('@/lib/polaris/sync-ssrf');
  return {
    ...actual,
    resolveWebhookTarget: async (url: string) => {
      const parsed = actual.parseWebhookUrl(url);
      if (!parsed.ok) return parsed;
      return { ok: true, url: parsed.url, host: parsed.host, path: parsed.url.pathname, pinned: { address: '8.8.8.8', family: 4 as const } };
    },
  };
});

import { GET, POST } from './route';
import { GET as getOne, PATCH, DELETE } from './[webhookId]/route';
import { POST as rotate } from './[webhookId]/rotate-secret/route';
import { POST as ping } from './[webhookId]/test/route';
import { GET as deliveries } from './[webhookId]/deliveries/route';
import { resetDurableLimits } from '@/lib/polaris/durable-limits';
import { DEMO_SANDBOX_KEY } from '@/lib/polaris/demo-public';

const ENC = randomBytes(32).toString('base64');
const KEY = 'tenant-key';

function auth(path: string, init?: RequestInit) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
}

beforeEach(() => {
  db.tenants = new Map([['ten_acme', { tenant_id: 'ten_acme', status: 'active' }]]);
  db.webhooks = [];
  db.deliveries = [];
  db.missing = false;
  db.queries = [];
  db.limits = new Map();
  resetDurableLimits();
  vi.stubEnv('POLARIS_API_KEYS', `${KEY}:ten_acme,other-key:ten_other`);
  vi.stubEnv('POLARIS_SYNC_SECRET_ENC_KEY', ENC);
  vi.stubEnv('NODE_ENV', 'test');
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetDurableLimits();
});

describe('sync webhook auth and isolation', () => {
  it('returns 401, demo 403, unprovisioned 403, suspended 403, and missing-key 503', async () => {
    expect((await GET(new Request('http://localhost/api/v1/polaris/sync/webhooks'))).status).toBe(401);
    expect(
      (
        await GET(
          new Request('http://localhost/api/v1/polaris/sync/webhooks', {
            headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}` },
          }),
        )
      ).status,
    ).toBe(403);

    db.tenants.delete('ten_acme');
    const missingTenant = await GET(auth('/api/v1/polaris/sync/webhooks'));
    expect(missingTenant.status).toBe(403);
    expect(await missingTenant.json()).toMatchObject({ error: 'tenant_not_provisioned' });

    db.tenants.set('ten_acme', { tenant_id: 'ten_acme', status: 'suspended' });
    expect((await GET(auth('/api/v1/polaris/sync/webhooks'))).status).toBe(403);

    db.tenants.set('ten_acme', { tenant_id: 'ten_acme', status: 'active' });
    vi.stubEnv('POLARIS_SYNC_SECRET_ENC_KEY', '');
    expect((await GET(auth('/api/v1/polaris/sync/webhooks'))).status).toBe(503);
  });

  it('creates a webhook, hides secrets on list, and 404s other-tenant or malformed ids', async () => {
    const created = await POST(
      auth('/api/v1/polaris/sync/webhooks', {
        method: 'POST',
        body: JSON.stringify({ url: 'https://hooks.example.com/polaris' }),
      }),
    );
    expect(created.status).toBe(201);
    const body = (await created.json()) as { webhook_id: string; signing_secret: string };
    expect(body.signing_secret.startsWith('whsec_')).toBe(true);

    const listed = await GET(auth('/api/v1/polaris/sync/webhooks'));
    const listBody = (await listed.json()) as { webhooks: Array<Record<string, unknown>> };
    expect(JSON.stringify(listBody)).not.toContain('whsec_');
    expect(JSON.stringify(listBody)).not.toContain('secret_ciphertext');

    db.tenants.set('ten_other', { tenant_id: 'ten_other', status: 'active' });
    const stolen = await getOne(
      new Request(`http://localhost/api/v1/polaris/sync/webhooks/${body.webhook_id}`, {
        headers: { Authorization: 'Bearer other-key' },
      }),
      { params: Promise.resolve({ webhookId: body.webhook_id }) },
    );
    expect(stolen.status).toBe(404);

    db.queries = [];
    const malformed = await getOne(auth('/api/v1/polaris/sync/webhooks/not-a-uuid'), {
      params: Promise.resolve({ webhookId: 'not-a-uuid' }),
    });
    expect(malformed.status).toBe(404);
    expect(db.queries).toEqual([]);

    const rotated = await rotate(auth(`/api/v1/polaris/sync/webhooks/${body.webhook_id}/rotate-secret`, { method: 'POST', body: '{}' }), {
      params: Promise.resolve({ webhookId: body.webhook_id }),
    });
    const rotatedBody = (await rotated.json()) as Record<string, unknown>;
    expect(rotated.status).toBe(200);
    expect(rotatedBody.signing_secret).toEqual(expect.stringMatching(/^whsec_/));
    expect(rotatedBody).not.toHaveProperty('previous_signing_secret');

    expect((await PATCH(auth(`/api/v1/polaris/sync/webhooks/${body.webhook_id}`, { method: 'PATCH', body: JSON.stringify({ status: 'paused' }) }), { params: Promise.resolve({ webhookId: body.webhook_id }) })).status).toBe(200);
    expect((await DELETE(auth(`/api/v1/polaris/sync/webhooks/${body.webhook_id}`, { method: 'DELETE' }), { params: Promise.resolve({ webhookId: body.webhook_id }) })).status).toBe(200);
    expect((await deliveries(auth(`/api/v1/polaris/sync/webhooks/${body.webhook_id}/deliveries`), { params: Promise.resolve({ webhookId: body.webhook_id }) })).status).toBe(200);
  });

  it('enforces validation, caps, store unavailability, and test rate limits', async () => {
    expect(
      (
        await POST(
          auth('/api/v1/polaris/sync/webhooks', {
            method: 'POST',
            body: JSON.stringify({ url: 'https://hooks.example.com/polaris', extra: 1 }),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          auth('/api/v1/polaris/sync/webhooks', {
            method: 'POST',
            body: JSON.stringify({ url: 'https://hooks.example.com/polaris', events: ['sync.ping'] }),
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await POST(
          auth('/api/v1/polaris/sync/webhooks', {
            method: 'POST',
            body: JSON.stringify({ url: 'https://hooks.example.com/polaris', description: 'x'.repeat(201) }),
          }),
        )
      ).status,
    ).toBe(400);

    for (let i = 0; i < 5; i += 1) {
      const created = await POST(
        auth('/api/v1/polaris/sync/webhooks', {
          method: 'POST',
          body: JSON.stringify({ url: `https://hooks.example.com/polaris-${i}` }),
        }),
      );
      expect(created.status).toBe(201);
    }
    const sixth = await POST(
      auth('/api/v1/polaris/sync/webhooks', {
        method: 'POST',
        body: JSON.stringify({ url: 'https://hooks.example.com/polaris-6' }),
      }),
    );
    expect(sixth.status).toBe(409);

    db.missing = true;
    expect((await GET(auth('/api/v1/polaris/sync/webhooks'))).status).toBe(503);
  });

  it('rate-limits /test per tenant and per endpoint', async () => {
    db.missing = false;
    const created = await POST(
      auth('/api/v1/polaris/sync/webhooks', {
        method: 'POST',
        body: JSON.stringify({ url: 'https://hooks.example.com/polaris' }),
      }),
    );
    const { webhook_id } = (await created.json()) as { webhook_id: string };
    const first = await ping(auth(`/api/v1/polaris/sync/webhooks/${webhook_id}/test`, { method: 'POST', body: '{}' }), {
      params: Promise.resolve({ webhookId: webhook_id }),
    });
    expect(first.status).toBe(200);
    const second = await ping(auth(`/api/v1/polaris/sync/webhooks/${webhook_id}/test`, { method: 'POST', body: '{}' }), {
      params: Promise.resolve({ webhookId: webhook_id }),
    });
    expect(second.status).toBe(429);
  });
});
