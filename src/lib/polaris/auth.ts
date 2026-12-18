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
    const key = pair.slice(0, separator);
    const tenant = pair.slice(separator + 1);
    if (tenant && safeEqual(presented, key)) return tenant;
  }
  return null;
}
