import 'server-only';
import { randomBytes } from 'node:crypto';
import { POLARIS_CHANGELOG_URL, POLARIS_SCHEMA_VERSION } from './changelog';
import { sha256Hex } from './hash';
import { polarisOpenApiSha256 } from './openapi-hash';
import { driftForPin } from './sync-drift';
import {
  assignDeliveryClaim,
  claimDeliveries,
  completeDelivery,
  enqueueDelivery,
  getWebhook,
  insertPingDelivery,
  listActiveSchemaWebhooks,
  updateWebhookFailureState,
  type SyncDeliveryRow,
  type SyncWebhookRow,
} from './sync-store';
import { decryptWebhookSecret, loadSyncEncKey, secretAad, signWebhookHeaders } from './sync-sign';
import { deliverPinnedWebhook, resolveWebhookTarget } from './sync-ssrf';

export const CHECK_URL = 'https://www.ursadefi.com/api/v1/polaris/sync/check';
const CLAIM_LIMIT = 50;
const CONCURRENCY = 5;
const CLAIM_CUTOFF_MS = 45_000;
const LEASE_SECONDS = 90;

const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000, 12 * 60 * 60_000];

export function deterministicEventId(eventType: string, schemaVersion: string, openapiSha256: string): string {
  return `evt_${sha256Hex(`${eventType}|${schemaVersion}|${openapiSha256}`).slice(0, 32)}`;
}

export function randomPingEventId(): string {
  return `evt_${randomBytes(16).toString('hex')}`;
}

export function schemaChangedPayload(args: {
  eventId: string;
  previousSchemaVersion: string | null;
  drift: 'none' | 'additive' | 'breaking';
}): Record<string, unknown> {
  return {
    id: args.eventId,
    type: 'schema.changed',
    created_at: new Date().toISOString(),
    schema_version: POLARIS_SCHEMA_VERSION,
    previous_schema_version: args.previousSchemaVersion,
    openapi_sha256: polarisOpenApiSha256(),
    drift: args.drift,
    changelog_url: POLARIS_CHANGELOG_URL,
    check_url: CHECK_URL,
  };
}

export async function enqueueSchemaChangedDeliveries(previousSchemaVersion: string | null): Promise<number> {
  const liveHash = polarisOpenApiSha256();
  const eventId = deterministicEventId('schema.changed', POLARIS_SCHEMA_VERSION, liveHash);
  const webhooks = await listActiveSchemaWebhooks();
  let enqueued = 0;
  for (const webhook of webhooks) {
    const drift = driftForPin(webhook.pinned_schema_version, previousSchemaVersion);
    const inserted = await enqueueDelivery({
      webhook_id: webhook.id,
      tenant_id: webhook.tenant_id,
      event_id: eventId,
      event_type: 'schema.changed',
      schema_version: POLARIS_SCHEMA_VERSION,
      openapi_sha256: liveHash,
      drift,
      payload: schemaChangedPayload({
        eventId,
        previousSchemaVersion: webhook.pinned_schema_version ?? previousSchemaVersion,
        drift,
      }),
    });
    if (inserted) enqueued += 1;
  }
  return enqueued;
}

function previousSecretUsable(webhook: SyncWebhookRow, now = Date.now()): boolean {
  if (!webhook.previous_secret_ciphertext || !webhook.previous_secret_expires_at || webhook.previous_secret_version == null) {
    return false;
  }
  return Date.parse(webhook.previous_secret_expires_at) > now;
}

async function decryptSecrets(webhook: SyncWebhookRow): Promise<{ current: string; previous: string | null } | null> {
  const key = loadSyncEncKey();
  if (!key.ok) return null;
  const current = decryptWebhookSecret(
    webhook.secret_ciphertext,
    secretAad(webhook.tenant_id, webhook.id, webhook.secret_version),
    key.key,
  );
  if (!current) return null;
  let previous: string | null = null;
  if (previousSecretUsable(webhook) && webhook.previous_secret_ciphertext && webhook.previous_secret_version != null) {
    previous = decryptWebhookSecret(
      webhook.previous_secret_ciphertext,
      secretAad(webhook.tenant_id, webhook.id, webhook.previous_secret_version),
      key.key,
    );
  }
  return { current, previous };
}

function nextRetryAt(attempt: number): string | null {
  if (attempt >= 6) return null;
  const delay = RETRY_DELAYS_MS[attempt - 1];
  if (!delay) return null;
  return new Date(Date.now() + delay).toISOString();
}

function appendHistory(history: unknown[], entry: Record<string, unknown>): unknown[] {
  return [...history, entry].slice(-6);
}

async function markInactive(delivery: SyncDeliveryRow): Promise<'failed'> {
  if (!delivery.claim_token) return 'failed';
  await completeDelivery({
    id: delivery.id,
    tenantId: delivery.tenant_id,
    claimToken: delivery.claim_token,
    patch: {
      status: 'failed',
      last_error: 'webhook_inactive',
      next_retry_at: null,
    },
  });
  return 'failed';
}

export async function attemptDelivery(delivery: SyncDeliveryRow): Promise<'delivered' | 'retrying' | 'failed'> {
  const webhook = await getWebhook(delivery.tenant_id, delivery.webhook_id, { includeDeleted: true });
  if (!webhook || webhook.deleted_at || webhook.status !== 'active') {
    return markInactive(delivery);
  }

  const secrets = await decryptSecrets(webhook);
  if (!secrets) {
    return finishAttempt(delivery, webhook, { ok: false, errorClass: 'secret_decrypt_failed' });
  }

  const target = await resolveWebhookTarget(webhook.url);
  if (!target.ok) {
    return finishAttempt(delivery, webhook, { ok: false, errorClass: 'ssrf_blocked' });
  }

  const rawBody = JSON.stringify(delivery.payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const headers = signWebhookHeaders({
    secret: secrets.current,
    previousSecret: secrets.previous,
    timestamp,
    deliveryId: delivery.id,
    rawBody,
    secretVersion: webhook.secret_version,
  });

  const result = await deliverPinnedWebhook({ target, rawBody, headers });
  return finishAttempt(delivery, webhook, result.ok ? { ok: true, status: result.status } : result);
}

async function finishAttempt(
  delivery: SyncDeliveryRow,
  webhook: SyncWebhookRow,
  result: { ok: true; status: number } | { ok: false; errorClass: string; status?: number },
): Promise<'delivered' | 'retrying' | 'failed'> {
  if (!delivery.claim_token) return 'failed';
  const attempt = delivery.attempt + 1;
  const history = appendHistory(Array.isArray(delivery.attempt_history) ? delivery.attempt_history : [], {
    attempt,
    at: new Date().toISOString(),
    http_status: result.ok ? result.status : result.status ?? null,
    error: result.ok ? null : result.errorClass.slice(0, 64),
  });

  if (result.ok) {
    await completeDelivery({
      id: delivery.id,
      tenantId: delivery.tenant_id,
      claimToken: delivery.claim_token,
      patch: {
        attempt,
        status: 'delivered',
        last_http_status: result.status,
        last_error: null,
        attempt_history: history,
        next_retry_at: null,
        delivered_at: new Date().toISOString(),
      },
    });
    await updateWebhookFailureState({
      tenantId: webhook.tenant_id,
      webhookId: webhook.id,
      consecutiveFailures: 0,
      disable: false,
    });
    return 'delivered';
  }

  const failedOut = attempt >= 6;
  await completeDelivery({
    id: delivery.id,
    tenantId: delivery.tenant_id,
    claimToken: delivery.claim_token,
    patch: {
      attempt,
      status: failedOut ? 'failed' : 'retrying',
      last_http_status: result.status ?? null,
      last_error: result.errorClass.slice(0, 64),
      attempt_history: history,
      next_retry_at: failedOut ? null : nextRetryAt(attempt),
    },
  });

  if (failedOut) {
    const consecutive = webhook.consecutive_failures + 1;
    await updateWebhookFailureState({
      tenantId: webhook.tenant_id,
      webhookId: webhook.id,
      consecutiveFailures: consecutive,
      disable: consecutive >= 20,
    });
  }
  return failedOut ? 'failed' : 'retrying';
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      out[current] = await fn(items[current]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return out;
}

export async function processDueDeliveries(startedAt = Date.now()): Promise<{
  attempted: number;
  delivered: number;
  retrying: number;
  failed: number;
}> {
  const counts = { attempted: 0, delivered: 0, retrying: 0, failed: 0 };
  if (Date.now() - startedAt >= CLAIM_CUTOFF_MS) return counts;
  const claimed = await claimDeliveries(CLAIM_LIMIT, LEASE_SECONDS);
  const work: SyncDeliveryRow[] = [];
  for (const row of claimed) {
    if (Date.now() - startedAt >= CLAIM_CUTOFF_MS) break;
    work.push(row);
  }
  const results = await mapPool(work, CONCURRENCY, (row) => attemptDelivery(row));
  counts.attempted = results.length;
  for (const result of results) {
    switch (result) {
      case 'delivered':
        counts.delivered += 1;
        break;
      case 'retrying':
        counts.retrying += 1;
        break;
      case 'failed':
        counts.failed += 1;
        break;
      default: {
        const neverResult: never = result;
        return neverResult;
      }
    }
  }
  return counts;
}

export async function deliverPingInline(args: {
  webhook: SyncWebhookRow;
}): Promise<{ delivery: SyncDeliveryRow; result: 'delivered' | 'retrying' | 'failed' }> {
  const eventId = randomPingEventId();
  const deliveryId = crypto.randomUUID();
  const payload = {
    id: eventId,
    type: 'sync.ping',
    created_at: new Date().toISOString(),
    schema_version: POLARIS_SCHEMA_VERSION,
    previous_schema_version: args.webhook.pinned_schema_version,
    openapi_sha256: polarisOpenApiSha256(),
    drift: 'none',
    changelog_url: POLARIS_CHANGELOG_URL,
    check_url: CHECK_URL,
  };
  const delivery = await insertPingDelivery({
    id: deliveryId,
    webhook_id: args.webhook.id,
    tenant_id: args.webhook.tenant_id,
    event_id: eventId,
    schema_version: POLARIS_SCHEMA_VERSION,
    openapi_sha256: polarisOpenApiSha256(),
    payload,
  });
  const token = crypto.randomUUID();
  await assignDeliveryClaim({
    id: delivery.id,
    tenantId: delivery.tenant_id,
    claimToken: token,
    leaseSeconds: 90,
  });
  const result = await attemptDelivery({ ...delivery, claim_token: token });
  return { delivery: { ...delivery, claim_token: token }, result };
}
