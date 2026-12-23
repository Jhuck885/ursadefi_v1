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
import { encryptWebhookSecret, generateWebhookSecret, loadSyncEncKey, secretAad } from '@/lib/polaris/sync-sign';
import { createWebhookRecord, listWebhooks, probeSyncStore, SyncStoreUnavailable, toPublicWebhook } from '@/lib/polaris/sync-store';
import { limitResponse } from '@/lib/polaris/sync-webhook-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CREATE_FIELDS = ['url', 'events', 'pinned_schema_version', 'description'] as const;

export async function GET(request: Request): Promise<Response> {
  const tenant = await requireSyncTenant(request);
  if (!tenant.ok) return tenant.response;
  const limit = await consumeSyncWebhookLimit(tenant.auth.tenantId);
  if (!limit.ok) return limitResponse(limit);
  try {
    await probeSyncStore();
    const rows = await listWebhooks(tenant.auth.tenantId);
    return polarisJson({ webhooks: rows.map(toPublicWebhook) });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const tenant = await requireSyncTenant(request);
  if (!tenant.ok) return tenant.response;
  const limit = await consumeSyncWebhookLimit(tenant.auth.tenantId);
  if (!limit.ok) return limitResponse(limit);

  const raw = await readSyncBodyText(request);
  if (!raw.ok) return polarisJson({ error: 'payload_too_large' }, 413);
  const parsed = parseJsonObject(raw.text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  const unknown = unknownField(parsed.value, CREATE_FIELDS);
  if (unknown) return polarisJson({ error: 'unknown_field', field: unknown }, 400);

  if (typeof parsed.value.url !== 'string' || parsed.value.url.length > 2048) {
    return polarisJson({ error: 'invalid_url' }, 400);
  }
  const events = validateEvents(parsed.value.events);
  if (!events) return polarisJson({ error: 'invalid_events' }, 400);
  const description = validateDescription(parsed.value.description);
  if (!description.ok) return polarisJson({ error: 'invalid_description' }, 400);
  const pinned = validatePinnedVersion(parsed.value.pinned_schema_version);
  if (!pinned.ok) return polarisJson({ error: 'invalid_pinned_schema_version' }, 400);

  const target = await resolveWebhookTarget(parsed.value.url);
  if (!target.ok) return polarisJson({ error: 'invalid_url', detail: target.reason }, 400);

  const key = loadSyncEncKey();
  if (!key.ok) return polarisJson({ error: 'sync_not_configured' }, 503);

  const webhookId = crypto.randomUUID();
  const signingSecret = generateWebhookSecret();
  const ciphertext = encryptWebhookSecret(signingSecret, secretAad(tenant.auth.tenantId, webhookId, 1), key.key);

  try {
    await probeSyncStore();
    const created = await createWebhookRecord({
      id: webhookId,
      tenantId: tenant.auth.tenantId,
      url: parsed.value.url,
      description: description.description,
      events,
      pinnedSchemaVersion: pinned.version,
      secretCiphertext: ciphertext,
    });
    switch (created.result) {
      case 'created': {
        const webhook = created.webhook ?? {};
        return polarisJson(
          {
            webhook_id: webhookId,
            url: parsed.value.url,
            events,
            status: 'active',
            signing_secret: signingSecret,
            secret_version: 1,
            created_at: typeof webhook.created_at === 'string' ? webhook.created_at : new Date().toISOString(),
          },
          201,
        );
      }
      case 'limit_active':
      case 'limit_total':
        return polarisJson({ error: created.result }, 409);
      case 'tenant_not_provisioned':
        return polarisJson(
          {
            error: 'tenant_not_provisioned',
            detail: 'Webhook management requires a polaris_tenants record for this tenant.',
          },
          403,
        );
      default:
        return polarisJson({ error: 'sync_unavailable' }, 503);
    }
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}
