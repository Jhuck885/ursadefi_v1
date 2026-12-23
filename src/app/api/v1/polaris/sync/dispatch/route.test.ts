import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const state = vi.hoisted(() => ({
  recorded: 'recorded' as 'recorded' | 'unchanged',
  enqueued: 0,
  processed: 0,
}));

vi.mock('@/lib/polaris/sync-store', () => ({
  SyncStoreUnavailable: class SyncStoreUnavailable extends Error {},
  probeSyncStore: async () => undefined,
  clearExpiredPreviousSecrets: async () => undefined,
  recordRelease: async () => ({ result: state.recorded, release: { previous_schema_version: '2026-12-21.1', breaking: false } }),
  latestRelease: async () => ({ schema_version: '2026-12-23.1', openapi_sha256: 'a'.repeat(64), previous_schema_version: '2026-12-21.1', breaking: false }),
  markReleaseBreaking: async () => undefined,
}));

vi.mock('@/lib/polaris/sync-deliver', async () => {
  const actual = await vi.importActual<typeof import('@/lib/polaris/sync-deliver')>('@/lib/polaris/sync-deliver');
  return {
    ...actual,
    enqueueSchemaChangedDeliveries: async () => {
      state.enqueued += 1;
      return state.enqueued === 1 ? 1 : 0;
    },
    processDueDeliveries: async () => {
      state.processed += 1;
      return { attempted: 1, delivered: 1, retrying: 0, failed: 0 };
    },
  };
});

import { GET, POST } from './route';
import { deterministicEventId } from '@/lib/polaris/sync-deliver';

const ENC = randomBytes(32).toString('base64');

beforeEach(() => {
  state.recorded = 'recorded';
  state.enqueued = 0;
  state.processed = 0;
  vi.stubEnv('POLARIS_SYNC_DISPATCH_SECRET', 'dispatch-secret');
  vi.stubEnv('CRON_SECRET', 'cron-secret');
  vi.stubEnv('POLARIS_SYNC_SECRET_ENC_KEY', ENC);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('sync dispatch', () => {
  it('uses distinct secrets for POST and GET and still processes retries when unchanged', async () => {
    const postCron = await POST(
      new Request('http://localhost/api/v1/polaris/sync/dispatch', {
        method: 'POST',
        headers: { Authorization: 'Bearer cron-secret' },
        body: '{}',
      }),
    );
    expect(postCron.status).toBe(401);

    const getDispatch = await GET(
      new Request('http://localhost/api/v1/polaris/sync/dispatch', {
        headers: { Authorization: 'Bearer dispatch-secret' },
      }),
    );
    expect(getDispatch.status).toBe(401);

    const first = await POST(
      new Request('http://localhost/api/v1/polaris/sync/dispatch', {
        method: 'POST',
        headers: { Authorization: 'Bearer dispatch-secret' },
        body: '{}',
      }),
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ release: 'recorded', attempted: 1 });

    state.recorded = 'unchanged';
    const second = await POST(
      new Request('http://localhost/api/v1/polaris/sync/dispatch', {
        method: 'POST',
        headers: { Authorization: 'Bearer dispatch-secret' },
        body: '{}',
      }),
    );
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ release: 'unchanged', attempted: 1 });
    expect(state.processed).toBe(2);
  });

  it('builds a deterministic event id and keeps SKIP LOCKED in the claim SQL', () => {
    const a = deterministicEventId('schema.changed', '2026-12-23.1', 'b'.repeat(64));
    const b = deterministicEventId('schema.changed', '2026-12-23.1', 'b'.repeat(64));
    expect(a).toBe(b);
    expect(a).toMatch(/^evt_[0-9a-f]{32}$/);
    const sql = readFileSync('supabase/migrations/0019_polaris_sync_webhooks.sql', 'utf8');
    expect(sql.toLowerCase()).toContain('for update skip locked');
  });
});
