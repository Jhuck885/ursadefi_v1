import 'server-only';
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { LookupAddress } from 'node:dns';
import type { LookupFunction } from 'node:net';

export type SsrfReject = { ok: false; reason: string };
export type ResolvedTarget = {
  ok: true;
  url: URL;
  host: string;
  path: string;
  pinned: { address: string; family: 4 | 6 };
};

const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;
const BLOCKED_HOSTS = new Set(['localhost', 'metadata.google.internal']);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

export type DnsLookupAll = (
  hostname: string,
  options: { all: true; verbatim: true },
) => Promise<LookupAddress[]>;

let dnsLookupAll: DnsLookupAll = (hostname, options) => dnsLookup(hostname, options);

export function setDnsLookupAllForTests(fn: DnsLookupAll | null): void {
  dnsLookupAll = fn ?? ((hostname, options) => dnsLookup(hostname, options));
}

function ipv4ToBytes(address: string): Uint8Array | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const bytes = new Uint8Array(4);
  for (let i = 0; i < 4; i += 1) {
    const part = parts[i] ?? '';
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    bytes[i] = n;
  }
  return bytes;
}

function inCidr4(bytes: Uint8Array, base: number[], prefix: number): boolean {
  const addr = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
  const net = ((base[0]! << 24) | (base[1]! << 16) | (base[2]! << 8) | base[3]!) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (addr & mask) === (net & mask);
}

export function isBlockedIpv4(address: string): boolean {
  const bytes = ipv4ToBytes(address);
  if (!bytes) return true;
  const ranges: Array<[number[], number]> = [
    [[0, 0, 0, 0], 8],
    [[10, 0, 0, 0], 8],
    [[100, 64, 0, 0], 10],
    [[127, 0, 0, 0], 8],
    [[169, 254, 0, 0], 16],
    [[172, 16, 0, 0], 12],
    [[192, 0, 0, 0], 24],
    [[192, 0, 2, 0], 24],
    [[192, 88, 99, 0], 24],
    [[192, 168, 0, 0], 16],
    [[198, 18, 0, 0], 15],
    [[198, 51, 100, 0], 24],
    [[203, 0, 113, 0], 24],
    [[224, 0, 0, 0], 4],
    [[240, 0, 0, 0], 4],
  ];
  return ranges.some(([base, prefix]) => inCidr4(bytes, base, prefix));
}

function parseHextet(part: string): number | null {
  if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
  return Number.parseInt(part, 16);
}

export function parseIpv6Bytes(address: string): Uint8Array | null {
  if (address.includes('%')) return null;
  let input = address.toLowerCase();
  if (input.startsWith('[') && input.endsWith(']')) input = input.slice(1, -1);
  const dotted = input.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const v4 = ipv4ToBytes(dotted[2] ?? '');
    if (!v4) return null;
    const hi = ((v4[0]! << 8) | v4[1]!).toString(16);
    const lo = ((v4[2]! << 8) | v4[3]!).toString(16);
    input = `${dotted[1]}${hi}:${lo}`;
  }
  const halves = input.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] === '' ? [] : (halves[0] ?? '').split(':');
  const tail = halves.length === 2 ? (halves[1] === '' ? [] : (halves[1] ?? '').split(':')) : [];
  if (head.some((part) => part === '') || tail.some((part) => part === '')) return null;
  const fill = 8 - head.length - tail.length;
  if (halves.length === 1 && head.length !== 8) return null;
  if (halves.length === 2 && fill < 0) return null;
  const hextets = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...tail];
  if (hextets.length !== 8) return null;
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i += 1) {
    const value = parseHextet(hextets[i] ?? '');
    if (value === null) return null;
    bytes[i * 2] = (value >> 8) & 0xff;
    bytes[i * 2 + 1] = value & 0xff;
  }
  return bytes;
}

function prefixMatch(bytes: Uint8Array, prefix: number[], bits: number): boolean {
  const full = Math.floor(bits / 8);
  const rem = bits % 8;
  for (let i = 0; i < full; i += 1) {
    if (bytes[i] !== (prefix[i] ?? 0)) return false;
  }
  if (rem === 0) return true;
  const mask = (0xff << (8 - rem)) & 0xff;
  return ((bytes[full] ?? 0) & mask) === ((prefix[full] ?? 0) & mask);
}

function ipv4FromBytes(bytes: Uint8Array, offset: number): string {
  return `${bytes[offset]}.${bytes[offset + 1]}.${bytes[offset + 2]}.${bytes[offset + 3]}`;
}

function allZero(bytes: Uint8Array, start: number, end: number): boolean {
  for (let i = start; i < end; i += 1) {
    if (bytes[i] !== 0) return false;
  }
  return true;
}

export function isBlockedIpv6(address: string): boolean {
  const bytes = parseIpv6Bytes(address);
  if (!bytes || bytes.length !== 16) return true;

  if (prefixMatch(bytes, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 128)) return true;
  if (prefixMatch(bytes, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], 128)) return true;
  if (prefixMatch(bytes, [0x01, 0x00], 64)) return true; // 100::/64
  if (prefixMatch(bytes, [0x20, 0x01, 0x00, 0x00], 32)) return true; // Teredo 2001::/32
  if (prefixMatch(bytes, [0x20, 0x01, 0x0d, 0xb8], 32)) return true;
  if (prefixMatch(bytes, [0x20, 0x02], 16)) return true; // 6to4
  if (prefixMatch(bytes, [0xfc], 7)) return true;
  if (prefixMatch(bytes, [0xfe, 0x80], 10)) return true;
  if (prefixMatch(bytes, [0xfe, 0xc0], 10)) return true;
  if (prefixMatch(bytes, [0xff], 8)) return true;

  const mapped = allZero(bytes, 0, 10) && bytes[10] === 0xff && bytes[11] === 0xff;
  if (mapped && isBlockedIpv4(ipv4FromBytes(bytes, 12))) return true;

  const compatible = allZero(bytes, 0, 12);
  const unspecified = allZero(bytes, 0, 16);
  const loopback = allZero(bytes, 0, 15) && bytes[15] === 1;
  if (compatible && !unspecified && !loopback && isBlockedIpv4(ipv4FromBytes(bytes, 12))) return true;

  const nat64 = bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b;
  if (nat64 && allZero(bytes, 4, 12) && isBlockedIpv4(ipv4FromBytes(bytes, 12))) return true;
  const nat64Local = bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b && bytes[4] === 0x00 && bytes[5] === 0x01;
  if (nat64Local && isBlockedIpv4(ipv4FromBytes(bytes, 12))) return true;

  if (bytes[0] === 0x20 && bytes[1] === 0x02 && isBlockedIpv4(ipv4FromBytes(bytes, 2))) return true;

  return false;
}

export function isBlockedAddress(address: string, family: number): boolean {
  if (family === 6 || address.includes(':')) return isBlockedIpv6(address);
  return isBlockedIpv4(address);
}

export function normalizeWebhookHost(hostname: string): string | null {
  const lowered = hostname.toLowerCase();
  const stripped = lowered.replace(/\.+$/, '');
  return stripped.length > 0 ? stripped : null;
}

export function parseWebhookUrl(input: string): { ok: true; url: URL; host: string } | SsrfReject {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'https_required' };
  if (url.username || url.password) return { ok: false, reason: 'credentials_forbidden' };
  if (url.hash) return { ok: false, reason: 'hash_forbidden' };
  if (url.port !== '' && url.port !== '443') return { ok: false, reason: 'port_forbidden' };
  const host = normalizeWebhookHost(url.hostname);
  if (!host) return { ok: false, reason: 'empty_host' };
  if (IPV4_LITERAL.test(host) || host.startsWith('[')) return { ok: false, reason: 'ip_literal' };
  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return { ok: false, reason: 'blocked_host' };
  }
  if (!host.includes('.')) return { ok: false, reason: 'single_label' };
  return { ok: true, url, host };
}

export async function resolveWebhookTarget(input: string): Promise<ResolvedTarget | SsrfReject> {
  const parsed = parseWebhookUrl(input);
  if (!parsed.ok) return parsed;
  let records: LookupAddress[];
  try {
    records = await dnsLookupAll(parsed.host, { all: true, verbatim: true });
  } catch {
    return { ok: false, reason: 'dns_failed' };
  }
  if (!records.length) return { ok: false, reason: 'dns_empty' };
  for (const record of records) {
    if (isBlockedAddress(record.address, record.family)) {
      return { ok: false, reason: 'blocked_address' };
    }
  }
  const first = records[0]!;
  const family: 4 | 6 = first.family === 6 ? 6 : 4;
  return {
    ok: true,
    url: parsed.url,
    host: parsed.host,
    path: `${parsed.url.pathname}${parsed.url.search}`,
    pinned: { address: first.address, family },
  };
}

export function pinnedLookup(pinned: { address: string; family: 4 | 6 }): LookupFunction {
  const lookup: LookupFunction = (_hostname, options, callback) => {
    if (options && options.all) {
      (callback as (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void)(null, [
        { address: pinned.address, family: pinned.family },
      ]);
    } else {
      (callback as (err: NodeJS.ErrnoException | null, address: string, family: number) => void)(
        null,
        pinned.address,
        pinned.family,
      );
    }
  };
  return lookup;
}

export type DeliveryAttemptResult =
  | { ok: true; status: number }
  | { ok: false; errorClass: string; status?: number };

const RESPONSE_CAP = 64 * 1024;
const CONNECT_TIMEOUT_MS = 3000;
const IDLE_TIMEOUT_MS = 5000;
const OVERALL_DEADLINE_MS = 5000;

export async function deliverPinnedWebhook(args: {
  target: ResolvedTarget;
  rawBody: string;
  headers: Record<string, string>;
}): Promise<DeliveryAttemptResult> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: DeliveryAttemptResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve(result);
    };

    const options: RequestOptions = {
      hostname: args.target.host,
      port: 443,
      path: args.target.path,
      method: 'POST',
      agent: false,
      lookup: pinnedLookup(args.target.pinned),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'polaris-sync-webhook/1',
        'Content-Length': String(Buffer.byteLength(args.rawBody, 'utf8')),
        ...args.headers,
      },
    };

    const req = httpsRequest(options, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        req.destroy();
        finish({ ok: false, errorClass: 'redirect', status });
        return;
      }
      let total = 0;
      res.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > RESPONSE_CAP) {
          res.destroy();
          req.destroy();
          req.socket?.destroy();
          finish({ ok: false, errorClass: 'response_too_large', status });
        }
      });
      res.on('end', () => {
        if (status >= 200 && status < 300) finish({ ok: true, status });
        else finish({ ok: false, errorClass: 'http_error', status });
      });
      res.on('error', () => finish({ ok: false, errorClass: 'response_error', status }));
    });

    const deadline = setTimeout(() => {
      req.destroy();
      req.socket?.destroy();
      finish({ ok: false, errorClass: 'timeout' });
    }, OVERALL_DEADLINE_MS);

    req.on('socket', (socket) => {
      socket.setTimeout(CONNECT_TIMEOUT_MS);
      socket.once('secureConnect', () => {
        socket.setTimeout(IDLE_TIMEOUT_MS);
      });
      socket.on('timeout', () => {
        req.destroy();
        socket.destroy();
        finish({ ok: false, errorClass: 'timeout' });
      });
    });

    req.on('error', () => finish({ ok: false, errorClass: 'request_error' }));
    req.write(args.rawBody);
    req.end();
  });
}
