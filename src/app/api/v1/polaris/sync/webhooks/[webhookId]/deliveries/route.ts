import { consumeSyncWebhookLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { requireSyncTenant } from '@/lib/polaris/sync-auth';
import { getWebhook, listDeliveries, SyncStoreUnavailable } from '@/lib/polaris/sync-store';
import { limitResponse, parseWebhookId, webhookNotFound } from '@/lib/polaris/sync-webhook-route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ webhookId: string }> };

export async function GET(request: Request, context: Ctx): Promise<Response> {
  const { webhookId } = await context.params;
  const id = parseWebhookId(webhookId);
  if (!id) return webhookNotFound();
  const tenant = await requireSyncTenant(request);
  if (!tenant.ok) return tenant.response;
  const limit = await consumeSyncWebhookLimit(tenant.auth.tenantId);
  if (!limit.ok) return limitResponse(limit);

  try {
    const webhook = await getWebhook(tenant.auth.tenantId, id, { includeDeleted: true });
    if (!webhook) return webhookNotFound();
    const deliveries = await listDeliveries(tenant.auth.tenantId, id, 100);
    return polarisJson({
      deliveries: deliveries.map((delivery) => ({
        delivery_id: delivery.id,
        event_id: delivery.event_id,
        event_type: delivery.event_type,
        schema_version: delivery.schema_version,
        drift: delivery.drift,
        status: delivery.status,
        attempt: delivery.attempt,
        last_http_status: delivery.last_http_status,
        last_error: delivery.last_error,
        attempt_history: delivery.attempt_history,
        created_at: delivery.created_at,
        delivered_at: delivery.delivered_at,
      })),
    });
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
    return polarisJson({ error: 'sync_unavailable' }, 503);
  }
}
