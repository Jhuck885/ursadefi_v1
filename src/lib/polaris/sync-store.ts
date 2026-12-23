import 'server-only';
import { polarisAdminClient } from './supabase';

export class SyncStoreUnavailable extends Error {
  constructor(detail = 'sync store unavailable') {
    super(detail);
    this.name = 'SyncStoreUnavailable';
  }
}

export type SyncWebhookRow = {
  id: string;
  tenant_id: string;
  url: string;
  description: string | null;
  events: string[];
  pinned_schema_version: string | null;
  status: 'active' | 'paused' | 'disabled';
  disabled_reason: string | null;
  secret_ciphertext: string;
  secret_version: number;
  previous_secret_ciphertext: string | null;
  previous_secret_version: number | null;
  previous_secret_expires_at: string | null;
  consecutive_failures: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type SyncDeliveryRow = {
  id: string;
  webhook_id: string;
  tenant_id: string;
  event_id: string;
  event_type: 'schema.changed' | 'sync.ping';
  schema_version: string;
  openapi_sha256: string;
  drift: 'none' | 'additive' | 'breaking';
  payload: Record<string, unknown>;
  attempt: number;
  status: 'pending' | 'delivered' | 'retrying' | 'failed';
  last_http_status: number | null;
  last_error: string | null;
  attempt_history: unknown[];
  next_retry_at: string | null;
  claimed_until: string | null;
  claim_token: string | null;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
};

export type PublicWebhook = {
  webhook_id: string;
  url: string;
  description: string | null;
  events: string[];
  pinned_schema_version: string | null;
  status: string;
  disabled_reason: string | null;
  secret_version: number;
  consecutive_failures: number;
  created_at: string;
  updated_at: string;
};

function client() {
  const admin = polarisAdminClient();
  if (!admin) throw new SyncStoreUnavailable('admin client unconfigured');
  return admin;
}

function fail(error: { code?: string; message?: string } | null): never {
  throw new SyncStoreUnavailable(error?.code === '42P01' || error?.code === 'PGRST205' ? 'migration 0019 missing' : 'query failed');
}

export function toPublicWebhook(row: SyncWebhookRow): PublicWebhook {
  return {
    webhook_id: row.id,
    url: row.url,
    description: row.description,
    events: row.events,
    pinned_schema_version: row.pinned_schema_version,
    status: row.status,
    disabled_reason: row.disabled_reason,
    secret_version: row.secret_version,
    consecutive_failures: row.consecutive_failures,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function lookupSyncTenant(tenantId: string): Promise<{ tenant_id: string; status: string } | null> {
  const { data, error } = await client()
    .from('polaris_tenants')
    .select('tenant_id, status')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  return { tenant_id: String(data.tenant_id), status: String(data.status) };
}

export async function probeSyncStore(): Promise<void> {
  const { error } = await client().from('polaris_sync_webhooks').select('id').limit(1);
  if (error) fail(error);
}

export async function createWebhookRecord(args: {
  id: string;
  tenantId: string;
  url: string;
  description: string | null;
  events: string[];
  pinnedSchemaVersion: string | null;
  secretCiphertext: string;
}): Promise<{ result: string; webhook?: Record<string, unknown> }> {
  const { data, error } = await client().rpc('polaris_sync_create_webhook', {
    p_id: args.id,
    p_tenant_id: args.tenantId,
    p_url: args.url,
    p_description: args.description,
    p_events: args.events,
    p_pinned_schema_version: args.pinnedSchemaVersion,
    p_secret_ciphertext: args.secretCiphertext,
  });
  if (error || !data || typeof data !== 'object') fail(error);
  return data as { result: string; webhook?: Record<string, unknown> };
}

export async function listWebhooks(tenantId: string): Promise<SyncWebhookRow[]> {
  const { data, error } = await client()
    .from('polaris_sync_webhooks')
    .select('*')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) fail(error);
  return (data ?? []) as SyncWebhookRow[];
}

export async function getWebhook(
  tenantId: string,
  webhookId: string,
  options?: { includeDeleted?: boolean },
): Promise<SyncWebhookRow | null> {
  let query = client().from('polaris_sync_webhooks').select('*').eq('id', webhookId).eq('tenant_id', tenantId);
  if (!options?.includeDeleted) query = query.is('deleted_at', null);
  const { data, error } = await query.maybeSingle();
  if (error) fail(error);
  return (data as SyncWebhookRow | null) ?? null;
}

export async function clearExpiredPreviousSecrets(nowIso = new Date().toISOString()): Promise<void> {
  const { error } = await client()
    .from('polaris_sync_webhooks')
    .update({
      previous_secret_ciphertext: null,
      previous_secret_version: null,
      previous_secret_expires_at: null,
    })
    .lte('previous_secret_expires_at', nowIso);
  if (error) fail(error);
}

export async function clearExpiredPreviousSecretForRow(tenantId: string, webhookId: string): Promise<SyncWebhookRow | null> {
  const row = await getWebhook(tenantId, webhookId);
  if (!row) return null;
  if (row.previous_secret_expires_at && Date.parse(row.previous_secret_expires_at) <= Date.now()) {
    const { data, error } = await client()
      .from('polaris_sync_webhooks')
      .update({
        previous_secret_ciphertext: null,
        previous_secret_version: null,
        previous_secret_expires_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', webhookId)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .select('*')
      .maybeSingle();
    if (error) fail(error);
    return (data as SyncWebhookRow | null) ?? null;
  }
  return row;
}

export async function setWebhookStatus(
  tenantId: string,
  webhookId: string,
  status: 'active' | 'paused',
): Promise<{ result: string }> {
  const { data, error } = await client().rpc('polaris_sync_set_webhook_status', {
    p_id: webhookId,
    p_tenant_id: tenantId,
    p_status: status,
  });
  if (error || !data || typeof data !== 'object') fail(error);
  return data as { result: string };
}

export async function updateWebhookFields(
  tenantId: string,
  webhookId: string,
  patch: {
    url?: string;
    description?: string | null;
    events?: string[];
    pinned_schema_version?: string | null;
  },
): Promise<SyncWebhookRow | null> {
  const { data, error } = await client()
    .from('polaris_sync_webhooks')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', webhookId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .select('*')
    .maybeSingle();
  if (error) fail(error);
  return (data as SyncWebhookRow | null) ?? null;
}

export async function rotateWebhookSecret(args: {
  tenantId: string;
  webhookId: string;
  nextCiphertext: string;
  nextVersion: number;
  previousCiphertext: string;
  previousVersion: number;
  previousExpiresAt: string;
}): Promise<SyncWebhookRow | null> {
  const { data, error } = await client()
    .from('polaris_sync_webhooks')
    .update({
      previous_secret_ciphertext: args.previousCiphertext,
      previous_secret_version: args.previousVersion,
      previous_secret_expires_at: args.previousExpiresAt,
      secret_ciphertext: args.nextCiphertext,
      secret_version: args.nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq('id', args.webhookId)
    .eq('tenant_id', args.tenantId)
    .is('deleted_at', null)
    .select('*')
    .maybeSingle();
  if (error) fail(error);
  return (data as SyncWebhookRow | null) ?? null;
}

export async function softDeleteWebhook(tenantId: string, webhookId: string): Promise<boolean> {
  const { data, error } = await client()
    .from('polaris_sync_webhooks')
    .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', webhookId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle();
  if (error) fail(error);
  return !!data;
}

export async function listDeliveries(tenantId: string, webhookId: string, limit = 100): Promise<SyncDeliveryRow[]> {
  const webhook = await getWebhook(tenantId, webhookId, { includeDeleted: true });
  if (!webhook) return [];
  const { data, error } = await client()
    .from('polaris_sync_deliveries')
    .select('*')
    .eq('webhook_id', webhookId)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) fail(error);
  return (data ?? []) as SyncDeliveryRow[];
}

export async function recordRelease(schemaVersion: string, openapiSha256: string): Promise<{
  result: 'recorded' | 'unchanged';
  release?: Record<string, unknown>;
}> {
  const { data, error } = await client().rpc('polaris_sync_record_release', {
    p_schema_version: schemaVersion,
    p_openapi_sha256: openapiSha256,
  });
  if (error || !data || typeof data !== 'object') fail(error);
  return data as { result: 'recorded' | 'unchanged'; release?: Record<string, unknown> };
}

export async function latestRelease(): Promise<{
  schema_version: string;
  openapi_sha256: string;
  previous_schema_version: string | null;
  breaking: boolean;
} | null> {
  const { data, error } = await client()
    .from('polaris_sync_schema_releases')
    .select('schema_version, openapi_sha256, previous_schema_version, breaking')
    .order('seq', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail(error);
  return (data as {
    schema_version: string;
    openapi_sha256: string;
    previous_schema_version: string | null;
    breaking: boolean;
  } | null) ?? null;
}

export async function markReleaseBreaking(schemaVersion: string, openapiSha256: string, breaking: boolean): Promise<void> {
  const { error } = await client()
    .from('polaris_sync_schema_releases')
    .update({ breaking })
    .eq('schema_version', schemaVersion)
    .eq('openapi_sha256', openapiSha256);
  if (error) fail(error);
}

export async function listActiveSchemaWebhooks(): Promise<SyncWebhookRow[]> {
  const { data, error } = await client()
    .from('polaris_sync_webhooks')
    .select('*')
    .eq('status', 'active')
    .is('deleted_at', null);
  if (error) fail(error);
  return ((data ?? []) as SyncWebhookRow[]).filter((row) => row.events.includes('schema.changed'));
}

export async function enqueueDelivery(row: {
  webhook_id: string;
  tenant_id: string;
  event_id: string;
  event_type: 'schema.changed' | 'sync.ping';
  schema_version: string;
  openapi_sha256: string;
  drift: 'none' | 'additive' | 'breaking';
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const { error } = await client().from('polaris_sync_deliveries').insert({
    webhook_id: row.webhook_id,
    tenant_id: row.tenant_id,
    event_id: row.event_id,
    event_type: row.event_type,
    schema_version: row.schema_version,
    openapi_sha256: row.openapi_sha256,
    drift: row.drift,
    payload: row.payload,
    status: 'pending',
    next_retry_at: new Date().toISOString(),
  });
  if (!error) return true;
  if (error.code === '23505') return false;
  fail(error);
}

export async function insertPingDelivery(row: {
  id: string;
  webhook_id: string;
  tenant_id: string;
  event_id: string;
  schema_version: string;
  openapi_sha256: string;
  payload: Record<string, unknown>;
}): Promise<SyncDeliveryRow> {
  const { data, error } = await client()
    .from('polaris_sync_deliveries')
    .insert({
      id: row.id,
      webhook_id: row.webhook_id,
      tenant_id: row.tenant_id,
      event_id: row.event_id,
      event_type: 'sync.ping',
      schema_version: row.schema_version,
      openapi_sha256: row.openapi_sha256,
      drift: 'none',
      payload: row.payload,
      status: 'pending',
      next_retry_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (error || !data) fail(error);
  return data as SyncDeliveryRow;
}

export async function claimDeliveries(limit: number, leaseSeconds: number): Promise<SyncDeliveryRow[]> {
  const { data, error } = await client().rpc('polaris_sync_claim_deliveries', {
    p_limit: limit,
    p_lease_seconds: leaseSeconds,
  });
  if (error) fail(error);
  return (data ?? []) as SyncDeliveryRow[];
}

export async function assignDeliveryClaim(args: {
  id: string;
  tenantId: string;
  claimToken: string;
  leaseSeconds: number;
}): Promise<boolean> {
  const { data, error } = await client()
    .from('polaris_sync_deliveries')
    .update({
      claim_token: args.claimToken,
      claimed_until: new Date(Date.now() + args.leaseSeconds * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', args.id)
    .eq('tenant_id', args.tenantId)
    .select('id')
    .maybeSingle();
  if (error) fail(error);
  return !!data;
}

export async function completeDelivery(args: {
  id: string;
  tenantId: string;
  claimToken: string;
  patch: Partial<SyncDeliveryRow>;
}): Promise<boolean> {
  const { data, error } = await client()
    .from('polaris_sync_deliveries')
    .update({ ...args.patch, updated_at: new Date().toISOString(), claimed_until: null })
    .eq('id', args.id)
    .eq('tenant_id', args.tenantId)
    .eq('claim_token', args.claimToken)
    .select('id')
    .maybeSingle();
  if (error) fail(error);
  return !!data;
}

export async function updateWebhookFailureState(args: {
  tenantId: string;
  webhookId: string;
  consecutiveFailures: number;
  disable: boolean;
}): Promise<void> {
  const patch: Record<string, unknown> = {
    consecutive_failures: args.consecutiveFailures,
    updated_at: new Date().toISOString(),
  };
  if (args.disable) {
    patch.status = 'disabled';
    patch.disabled_reason = 'consecutive_delivery_failures';
  }
  if (args.consecutiveFailures === 0) {
    patch.consecutive_failures = 0;
  }
  const { error } = await client()
    .from('polaris_sync_webhooks')
    .update(patch)
    .eq('id', args.webhookId)
    .eq('tenant_id', args.tenantId);
  if (error) fail(error);
}

