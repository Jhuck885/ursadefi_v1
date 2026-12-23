import 'server-only';
import { authenticatePolarisRequest, type PolarisAuthContext } from './auth';
import { polarisJson } from './http';
import { isSyncEncConfigured } from './sync-sign';
import { lookupSyncTenant, SyncStoreUnavailable } from './sync-store';

export type SyncTenantOk = { ok: true; auth: PolarisAuthContext };
export type SyncTenantErr = { ok: false; response: Response };

export async function requireSyncTenant(request: Request): Promise<SyncTenantOk | SyncTenantErr> {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) return { ok: false, response: polarisJson({ error: 'unauthorized' }, 401) };
  if (auth.mode === 'demo') return { ok: false, response: polarisJson({ error: 'demo_key_not_allowed' }, 403) };
  if (!isSyncEncConfigured()) return { ok: false, response: polarisJson({ error: 'sync_not_configured' }, 503) };

  try {
    const tenant = await lookupSyncTenant(auth.tenantId);
    if (!tenant) {
      return {
        ok: false,
        response: polarisJson(
          {
            error: 'tenant_not_provisioned',
            detail: 'Webhook management requires a polaris_tenants record for this tenant.',
          },
          403,
        ),
      };
    }
    if (tenant.status !== 'active') {
      return { ok: false, response: polarisJson({ error: 'tenant_suspended' }, 403) };
    }
    return { ok: true, auth };
  } catch (error) {
    if (error instanceof SyncStoreUnavailable) {
      return { ok: false, response: polarisJson({ error: 'sync_unavailable' }, 503) };
    }
    return { ok: false, response: polarisJson({ error: 'sync_unavailable' }, 503) };
  }
}
