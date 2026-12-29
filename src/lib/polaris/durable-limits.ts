import { polarisAdminClient } from './supabase';
import { consumePdfAiRateLimit, PDF_AI_RATE_LIMIT } from './rate-limit';

export const TENANT_VERIFY_RATE_LIMIT = { max: 60, windowMs: 15 * 60 * 1000 };
export const LEAD_RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 };
export const PILOT_DURABLE_RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 };
export const A2A_RATE_LIMIT = { max: 30, windowMs: 15 * 60 * 1000 };
export const VLM_HEALTH_PROBE_RATE_LIMIT = { max: 3, windowMs: 15 * 60 * 1000 };
export const DEMO_AI_DAILY_CAP = 200;
export const SYNC_CHECK_RATE_LIMIT = { max: 60, windowMs: 15 * 60 * 1000 };
export const SYNC_WEBHOOK_RATE_LIMIT = { max: 30, windowMs: 15 * 60 * 1000 };
export const SYNC_WEBHOOK_TEST_RATE_LIMIT = { max: 5, windowMs: 15 * 60 * 1000 };
export const SYNC_WEBHOOK_TEST_ENDPOINT_RATE_LIMIT = { max: 1, windowMs: 60 * 1000 };

export type LimitResult =
  | { ok: true }
  | { ok: false; retryAfterSec: number; unavailable?: boolean };

const memoryTenantLimiter = new Map<string, number[]>();
let memoryDemoDaily = { day: '', count: 0 };

export function resetDurableLimits(): void {
  memoryTenantLimiter.clear();
  memoryDemoDaily = { day: '', count: 0 };
}

function failClosed(): LimitResult {
  return { ok: false, retryAfterSec: 60, unavailable: true };
}

function allowMemoryFallback(): boolean {
  return process.env.NODE_ENV !== 'production';
}

function memoryConsume(bucket: string, max: number, windowMs: number, now: number): LimitResult {
  const windowStart = now - windowMs;
  const hits = (memoryTenantLimiter.get(bucket) ?? []).filter((stamp) => stamp > windowStart);
  if (hits.length >= max) {
    memoryTenantLimiter.set(bucket, hits);
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) };
  }
  hits.push(now);
  memoryTenantLimiter.set(bucket, hits);
  return { ok: true };
}

async function rpcWithRetry(
  client: NonNullable<ReturnType<typeof polarisAdminClient>>,
  fn: string,
  args: Record<string, unknown>,
): Promise<{ data: unknown; error: unknown }> {
  let result = await client.rpc(fn, args);
  if (result.error && allowMemoryFallback() === false) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    result = await client.rpc(fn, args);
  }
  return result;
}

async function postgresConsume(bucket: string, max: number, windowMs: number): Promise<LimitResult | null> {
  const client = polarisAdminClient();
  if (!client) return allowMemoryFallback() ? null : failClosed();
  const { data, error } = await rpcWithRetry(client, 'polaris_consume_rate_limit', {
    p_bucket: bucket,
    p_max: max,
    p_window_seconds: Math.ceil(windowMs / 1000),
  });
  if (error || !data || typeof data !== 'object') return failClosed();
  const row = data as { ok?: boolean; retry_after_sec?: number };
  if (row.ok) return { ok: true };
  return { ok: false, retryAfterSec: Math.max(1, Number(row.retry_after_sec) || 60) };
}

export async function consumeDemoPdfAiLimit(ip: string, now = Date.now()): Promise<LimitResult> {
  const durable = await postgresConsume(`demo-pdf:${ip.slice(0, 128) || 'unknown'}`, PDF_AI_RATE_LIMIT.max, PDF_AI_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return consumePdfAiRateLimit(ip, now);
}

export async function consumeLeadRateLimit(ip: string, now = Date.now()): Promise<LimitResult> {
  const durable = await postgresConsume(`lead:${ip.slice(0, 128) || 'unknown'}`, LEAD_RATE_LIMIT.max, LEAD_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(`lead:${ip}`, LEAD_RATE_LIMIT.max, LEAD_RATE_LIMIT.windowMs, now);
}

export async function consumePilotDurableRateLimit(ip: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `pilot:${ip.slice(0, 128) || 'unknown'}`;
  const durable = await postgresConsume(bucket, PILOT_DURABLE_RATE_LIMIT.max, PILOT_DURABLE_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(bucket, PILOT_DURABLE_RATE_LIMIT.max, PILOT_DURABLE_RATE_LIMIT.windowMs, now);
}

export async function consumeA2aRateLimit(ip: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `a2a:${ip.slice(0, 128) || 'unknown'}`;
  const durable = await postgresConsume(bucket, A2A_RATE_LIMIT.max, A2A_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(bucket, A2A_RATE_LIMIT.max, A2A_RATE_LIMIT.windowMs, now);
}

export async function consumeVlmHealthProbeLimit(ip: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `vlm-health:${ip.slice(0, 128) || 'unknown'}`;
  const durable = await postgresConsume(bucket, VLM_HEALTH_PROBE_RATE_LIMIT.max, VLM_HEALTH_PROBE_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(bucket, VLM_HEALTH_PROBE_RATE_LIMIT.max, VLM_HEALTH_PROBE_RATE_LIMIT.windowMs, now);
}

export async function consumeTenantVerifyLimit(tenantId: string, now = Date.now()): Promise<LimitResult> {
  const durable = await postgresConsume(
    `tenant:${tenantId.slice(0, 80)}`,
    TENANT_VERIFY_RATE_LIMIT.max,
    TENANT_VERIFY_RATE_LIMIT.windowMs,
  );
  if (durable) return durable;
  return memoryConsume(`tenant:${tenantId}`, TENANT_VERIFY_RATE_LIMIT.max, TENANT_VERIFY_RATE_LIMIT.windowMs, now);
}

export async function consumeSyncCheckLimit(ip: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `sync-check:${ip.slice(0, 128) || 'unknown'}`;
  const durable = await postgresConsume(bucket, SYNC_CHECK_RATE_LIMIT.max, SYNC_CHECK_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(bucket, SYNC_CHECK_RATE_LIMIT.max, SYNC_CHECK_RATE_LIMIT.windowMs, now);
}

export async function consumeSyncWebhookLimit(tenantId: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `sync-webhook:${tenantId.slice(0, 80)}`;
  const durable = await postgresConsume(bucket, SYNC_WEBHOOK_RATE_LIMIT.max, SYNC_WEBHOOK_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(bucket, SYNC_WEBHOOK_RATE_LIMIT.max, SYNC_WEBHOOK_RATE_LIMIT.windowMs, now);
}

export async function consumeSyncWebhookTestLimit(tenantId: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `sync-webhook-test:${tenantId.slice(0, 80)}`;
  const durable = await postgresConsume(bucket, SYNC_WEBHOOK_TEST_RATE_LIMIT.max, SYNC_WEBHOOK_TEST_RATE_LIMIT.windowMs);
  if (durable) return durable;
  return memoryConsume(bucket, SYNC_WEBHOOK_TEST_RATE_LIMIT.max, SYNC_WEBHOOK_TEST_RATE_LIMIT.windowMs, now);
}

export async function consumeSyncWebhookTestEndpointLimit(webhookId: string, now = Date.now()): Promise<LimitResult> {
  const bucket = `sync-webhook-test-ep:${webhookId}`;
  const durable = await postgresConsume(
    bucket,
    SYNC_WEBHOOK_TEST_ENDPOINT_RATE_LIMIT.max,
    SYNC_WEBHOOK_TEST_ENDPOINT_RATE_LIMIT.windowMs,
  );
  if (durable) return durable;
  return memoryConsume(
    bucket,
    SYNC_WEBHOOK_TEST_ENDPOINT_RATE_LIMIT.max,
    SYNC_WEBHOOK_TEST_ENDPOINT_RATE_LIMIT.windowMs,
    now,
  );
}

export async function consumeDemoAiDailyCap(now = Date.now()): Promise<LimitResult> {
  const client = polarisAdminClient();
  if (!client) {
    if (!allowMemoryFallback()) return failClosed();
  } else {
    const { data, error } = await rpcWithRetry(client, 'polaris_consume_demo_ai_daily', { p_max: DEMO_AI_DAILY_CAP });
    if (error || !data || typeof data !== 'object') return failClosed();
    const row = data as { ok?: boolean; retry_after_sec?: number };
    if (row.ok) return { ok: true };
    return { ok: false, retryAfterSec: Math.max(1, Number(row.retry_after_sec) || 3600) };
  }
  const day = new Date(now).toISOString().slice(0, 10);
  if (memoryDemoDaily.day !== day) memoryDemoDaily = { day, count: 0 };
  if (memoryDemoDaily.count >= DEMO_AI_DAILY_CAP) return { ok: false, retryAfterSec: 3600 };
  memoryDemoDaily.count += 1;
  return { ok: true };
}
