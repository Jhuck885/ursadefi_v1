import { timingSafeEqual } from 'crypto';
import { DEMO_SANDBOX_KEY, DEMO_TENANT_ID } from './demo-public';
import { sha256Hex } from './hash';
import { polarisAdminClient } from './supabase';

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/.exec(header);
  return match ? match[1] : null;
}

/** Demo sandbox key, plus optional POLARIS_API_KEYS entries of `key:tenant`. */
export function tenantFromAuthorization(header: string | null): string | null {
  const presented = bearerToken(header);
  if (!presented) return null;
  if (safeEqual(presented, DEMO_SANDBOX_KEY)) return DEMO_TENANT_ID;
  const configured = process.env.POLARIS_API_KEYS;
  if (!configured) return null;
  for (const pair of configured.split(',')) {
    const separator = pair.indexOf(':');
    if (separator <= 0) continue;
    const key = pair.slice(0, separator).trim();
    const tenant = pair.slice(separator + 1).trim();
    if (key && tenant && safeEqual(presented, key)) return tenant;
  }
  return null;
}

const DEMO_SESSION_RE = /^[a-zA-Z0-9_-]{8,64}$/;

/**
 * Isolates concurrent browser demo visitors without affecting real API tenants.
 * Ignored unless authenticated with the public sandbox credential.
 */
export function demoScopeFromHeaders(tenantId: string, headers: Headers): string {
  if (tenantId !== DEMO_TENANT_ID) return tenantId;
  const session = headers.get('x-polaris-demo-session')?.trim();
  if (!session || !DEMO_SESSION_RE.test(session)) return DEMO_TENANT_ID;
  return `${DEMO_TENANT_ID}:${session}`;
}

export type PolarisAuthContext = {
  tenantId: string;
  storeScope: string;
  mode: 'demo' | 'tenant';
};

/**
 * Authenticates a Polaris One API request against the demo sandbox credential,
 * POLARIS_API_KEYS env fallback, or SHA-256 hashed keys in public.polaris_api_keys.
 * Fails closed (returns null) if unknown, revoked, suspended, or DB lookup fails.
 */
export async function authenticatePolarisRequest(
  authHeader: string | null,
  headers: Headers,
): Promise<PolarisAuthContext | null> {
  const syncTenant = tenantFromAuthorization(authHeader);
  if (syncTenant) {
    return syncTenant === DEMO_TENANT_ID
      ? { tenantId: DEMO_TENANT_ID, storeScope: demoScopeFromHeaders(DEMO_TENANT_ID, headers), mode: 'demo' }
      : { tenantId: syncTenant, storeScope: syncTenant, mode: 'tenant' };
  }

  const presented = bearerToken(authHeader);
  if (!presented) return null;
  const client = polarisAdminClient();
  if (!client) return null;

  const keyHash = sha256Hex(presented);
  const { data: keyRow, error: keyError } = await client
    .from('polaris_api_keys')
    .select('id, tenant_id, revoked_at')
    .eq('key_hash', keyHash)
    .maybeSingle();

  if (keyError || !keyRow || keyRow.revoked_at) return null;
  const tenantId = typeof keyRow.tenant_id === 'string' ? keyRow.tenant_id : '';
  if (!tenantId) return null;

  const { data: tenantRow, error: tenantError } = await client
    .from('polaris_tenants')
    .select('status')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (tenantError || !tenantRow || tenantRow.status !== 'active') return null;

  try {
    await client
      .from('polaris_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', keyRow.id);
  } catch {
    // Best-effort audit timestamp; do not block verification on metadata update.
  }

  return { tenantId, storeScope: tenantId, mode: 'tenant' };
}
