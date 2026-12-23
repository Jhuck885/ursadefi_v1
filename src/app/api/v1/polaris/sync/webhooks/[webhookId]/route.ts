import { consumeSyncWebhookLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { requireSyncTenant } from '@/lib/polaris/sync-auth';
import {
  parseJsonObject,
  readSyncBodyText,
  unknownField,
  validateDescription,
  validateEvents,
  validatePinnedVersion,
} from '@/lib/polaris/sync-body';
import { resolveWebhookTarget } from '@/lib/polaris/sync-ssrf';
import {
  clearExpiredPreviousSecretForRow,
  getWebhook,
  listDeliveries,
  setWebhookStatus,
  softDeleteWebhook,
  SyncStoreUnavailable,
  toPublicWebhook,
  updateWebhookFields,
} from '@/lib/polaris/sync-store';
import { limitResponse, parseWebhookId, webhookNotFound } from '@/lib/polaris/sync-webhook-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ webhookId: string }> };

const PATCH_FIELDS = ['url', 'events', 'pinned_schema_version', 'description', 'status'] as const;

async function loadOwned(request: Request, webhookId: string) {
  const id = parseWebhookId(webhookId);
  if (!id) return { ok: false as const, response: webhookNotFound() };
  const tenant = await requireSyncTenant(request);
  if (!tenant.ok) return tenant;
  const limit = await consumeSyncWebhookLimit(tenant.auth.tenantId);
  if (!limit.ok) return { ok: false as const, response: limitResponse(limit) };
  return { ok: true as const, auth: tenant.auth, webhookId: id };
}

export async function GET(request: Request, context: Ctx): Promise<Response> {
  const { webhookId } = await context.params;
  const owned = await loadOwned(request, webhookId);
  if (!owned.ok) return owned.response;
  try {
    const row = await clearExpiredPreviousSecretForRow(owned.auth.tenantId, owned.webhookId);
    if (!row) return webhookNotFound();
    const deliveries = await listDeliveries(owned.auth.tenantId, owned.webhookId, 10);
    return polarisJson({
      ...toPublicWebhook(row),
      recent_deliveries: deliveries.map((delivery) => ({
        delivery_id: delivery.id,
        event_id: delivery.event_id,
        event_type: delivery.event_type,
        status: delivery.status,
        attempt: delivery.attempt,
        last_http_status: delivery.last_http_status,
        last_error: delivery.last_error,
        created_at: delivery.created_at,
      })),
    });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}

export async function PATCH(request: Request, context: Ctx): Promise<Response> {
  const { webhookId } = await context.params;
  const owned = await loadOwned(request, webhookId);
  if (!owned.ok) return owned.response;

  const raw = await readSyncBodyText(request);
  if (!raw.ok) return polarisJson({ error: 'payload_too_large' }, 413);
  const parsed = parseJsonObject(raw.text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  const unknown = unknownField(parsed.value, PATCH_FIELDS);
  if (unknown) return polarisJson({ error: 'unknown_field', field: unknown }, 400);

  try {
    const existing = await getWebhook(owned.auth.tenantId, owned.webhookId);
    if (!existing) return webhookNotFound();

    const patch: {
      url?: string;
      description?: string | null;
      events?: string[];
      pinned_schema_version?: string | null;
    } = {};

    if (parsed.value.url !== undefined) {
      if (typeof parsed.value.url !== 'string' || parsed.value.url.length > 2048) {
        return polarisJson({ error: 'invalid_url' }, 400);
      }
      const target = await resolveWebhookTarget(parsed.value.url);
      if (!target.ok) return polarisJson({ error: 'invalid_url', detail: target.reason }, 400);
      patch.url = parsed.value.url;
    }
    if (parsed.value.events !== undefined) {
      const events = validateEvents(parsed.value.events);
      if (!events) return polarisJson({ error: 'invalid_events' }, 400);
      patch.events = events;
    }
    if (parsed.value.description !== undefined) {
      const description = validateDescription(parsed.value.description);
      if (!description.ok) return polarisJson({ error: 'invalid_description' }, 400);
      patch.description = description.description;
    }
    if (parsed.value.pinned_schema_version !== undefined) {
      const pinned = validatePinnedVersion(parsed.value.pinned_schema_version);
      if (!pinned.ok) return polarisJson({ error: 'invalid_pinned_schema_version' }, 400);
      patch.pinned_schema_version = pinned.version;
    }
    if (parsed.value.status !== undefined) {
      if (parsed.value.status !== 'active' && parsed.value.status !== 'paused') {
        return polarisJson({ error: 'invalid_status' }, 400);
      }
      const updated = await setWebhookStatus(owned.auth.tenantId, owned.webhookId, parsed.value.status);
      if (updated.result === 'not_found') return webhookNotFound();
      if (updated.result === 'limit_active') return polarisJson({ error: 'limit_active' }, 409);
      if (updated.result !== 'updated') return polarisJson({ error: 'invalid_status' }, 400);
    }

    const row =
      Object.keys(patch).length > 0
        ? await updateWebhookFields(owned.auth.tenantId, owned.webhookId, patch)
        : await getWebhook(owned.auth.tenantId, owned.webhookId);
    if (!row) return webhookNotFound();
    return polarisJson(toPublicWebhook(row));
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}

export async function DELETE(request: Request, context: Ctx): Promise<Response> {
  const { webhookId } = await context.params;
  const owned = await loadOwned(request, webhookId);
  if (!owned.ok) return owned.response;
  try {
    const deleted = await softDeleteWebhook(owned.auth.tenantId, owned.webhookId);
    if (!deleted) return webhookNotFound();
    return polarisJson({ ok: true, webhook_id: owned.webhookId });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}
