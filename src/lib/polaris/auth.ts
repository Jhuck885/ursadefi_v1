import { timingSafeEqual } from 'crypto';
import { DEMO_SANDBOX_KEY, DEMO_TENANT_ID } from './demo-public';

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Demo sandbox key, plus optional POLARIS_API_KEYS entries of `key:tenant`. */
export function tenantFromAuthorization(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/.exec(header);
  if (!match) return null;
  const presented = match[1];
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
