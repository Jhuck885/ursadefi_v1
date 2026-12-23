import { consumeSyncWebhookLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { requireSyncTenant } from '@/lib/polaris/sync-auth';
import { parseJsonObject, readSyncBodyText, unknownField } from '@/lib/polaris/sync-body';
import { encryptWebhookSecret, generateWebhookSecret, loadSyncEncKey, secretAad } from '@/lib/polaris/sync-sign';
import {
  clearExpiredPreviousSecretForRow,
  rotateWebhookSecret,
  SyncStoreUnavailable,
} from '@/lib/polaris/sync-store';
import { limitResponse, parseWebhookId, webhookNotFound } from '@/lib/polaris/sync-webhook-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ webhookId: string }> };

export async function POST(request: Request, context: Ctx): Promise<Response> {
  const { webhookId } = await context.params;
  const id = parseWebhookId(webhookId);
  if (!id) return webhookNotFound();
  const tenant = await requireSyncTenant(request);
  if (!tenant.ok) return tenant.response;
  const limit = await consumeSyncWebhookLimit(tenant.auth.tenantId);
  if (!limit.ok) return limitResponse(limit);

  const raw = await readSyncBodyText(request);
  if (!raw.ok) return polarisJson({ error: 'payload_too_large' }, 413);
  const parsed = parseJsonObject(raw.text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  const unknown = unknownField(parsed.value, []);
  if (unknown) return polarisJson({ error: 'unknown_field', field: unknown }, 400);

  const key = loadSyncEncKey();
  if (!key.ok) return polarisJson({ error: 'sync_not_configured' }, 503);

  try {
    const row = await clearExpiredPreviousSecretForRow(tenant.auth.tenantId, id);
    if (!row) return webhookNotFound();
    const nextSecret = generateWebhookSecret();
    const nextVersion = row.secret_version + 1;
    const ciphertext = encryptWebhookSecret(nextSecret, secretAad(tenant.auth.tenantId, id, nextVersion), key.key);
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const updated = await rotateWebhookSecret({
      tenantId: tenant.auth.tenantId,
      webhookId: id,
      nextCiphertext: ciphertext,
      nextVersion,
      previousCiphertext: row.secret_ciphertext,
      previousVersion: row.secret_version,
      previousExpiresAt: expires,
    });
    if (!updated) return webhookNotFound();
    return polarisJson({ signing_secret: nextSecret, secret_version: nextVersion });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}
