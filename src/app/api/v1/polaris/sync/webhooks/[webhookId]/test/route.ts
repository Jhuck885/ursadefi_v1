import { consumeSyncWebhookTestEndpointLimit, consumeSyncWebhookTestLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { requireSyncTenant } from '@/lib/polaris/sync-auth';
import { parseJsonObject, readSyncBodyText, unknownField } from '@/lib/polaris/sync-body';
import { deliverPingInline } from '@/lib/polaris/sync-deliver';
import { getWebhook, SyncStoreUnavailable } from '@/lib/polaris/sync-store';
import { limitResponse, parseWebhookId, webhookNotFound } from '@/lib/polaris/sync-webhook-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Ctx = { params: Promise<{ webhookId: string }> };

export async function POST(request: Request, context: Ctx): Promise<Response> {
  const { webhookId } = await context.params;
  const id = parseWebhookId(webhookId);
  if (!id) return webhookNotFound();
  const tenant = await requireSyncTenant(request);
  if (!tenant.ok) return tenant.response;

  const tenantLimit = await consumeSyncWebhookTestLimit(tenant.auth.tenantId);
  if (!tenantLimit.ok) return limitResponse(tenantLimit);
  const endpointLimit = await consumeSyncWebhookTestEndpointLimit(id);
  if (!endpointLimit.ok) return limitResponse(endpointLimit);

  const raw = await readSyncBodyText(request);
  if (!raw.ok) return polarisJson({ error: 'payload_too_large' }, 413);
  const parsed = parseJsonObject(raw.text);
  if (!parsed.ok) return polarisJson({ error: 'invalid_json' }, 400);
  const unknown = unknownField(parsed.value, []);
  if (unknown) return polarisJson({ error: 'unknown_field', field: unknown }, 400);

  try {
    const webhook = await getWebhook(tenant.auth.tenantId, id);
    if (!webhook) return webhookNotFound();
    const ping = await deliverPingInline({ webhook });
    return polarisJson({
      ok: ping.result === 'delivered',
      delivery_id: ping.delivery.id,
      status: ping.result,
    });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}
