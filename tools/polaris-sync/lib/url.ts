import { PolarisSyncError } from './errors.ts';

export const DEFAULT_BASE_URL = 'https://www.ursadefi.com';

const BLOCKED_HOSTS = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal']);

function hostnameOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

function ipv4Parts(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

export function isPrivateOrLocalHost(host: string): boolean {
  const normalized = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (BLOCKED_HOSTS.has(normalized) || normalized.endsWith('.localhost') || normalized.endsWith('.local')) {
    return true;
  }
  if (
    normalized === '::' ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:0' ||
    normalized === '0:0:0:0:0:0:0:1' ||
    normalized.startsWith('::ffff:')
  ) {
    return true;
  }
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) return true;

  const ipv4 = ipv4Parts(normalized);
  if (!ipv4) return false;
  const [a, b] = ipv4;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function assertSafeBaseUrl(raw: string, options?: { allowTestInsecure?: boolean }): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PolarisSyncError('Base URL is not a valid URL.');
  }

  if (options?.allowTestInsecure) return url;

  if (url.protocol !== 'https:') {
    throw new PolarisSyncError('Base URL must use https://.');
  }
  if (url.username || url.password) {
    throw new PolarisSyncError('Base URL must not include credentials.');
  }
  if (isPrivateOrLocalHost(hostnameOf(url))) {
    throw new PolarisSyncError('Base URL must not target a loopback, link-local, or private address.');
  }
  return url;
}

export function joinUrl(base: URL, path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return new URL(normalized, base).toString();
}
