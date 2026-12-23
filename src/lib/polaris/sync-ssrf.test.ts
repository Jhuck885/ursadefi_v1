import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const httpsState = vi.hoisted(() => ({
  lastOptions: null as Record<string, unknown> | null,
  mode: 'ok' as 'ok' | 'redirect' | 'oversize' | 'hang',
}));

vi.mock('node:https', () => ({
  request: (options: Record<string, unknown>, callback: (res: EventEmitter & { statusCode: number; resume: () => void; destroy: () => void }) => void) => {
    httpsState.lastOptions = options;
    const req = new EventEmitter() as EventEmitter & {
      write: (chunk: string) => void;
      end: () => void;
      destroy: () => void;
      socket?: { destroy: () => void; setTimeout: (ms: number) => void; once: (ev: string, fn: () => void) => void; on: (ev: string, fn: () => void) => void };
    };
    req.write = () => undefined;
    req.destroy = () => undefined;
    req.end = () => {
      const socket = {
        destroyed: false,
        destroy() {
          this.destroyed = true;
        },
        setTimeout() {},
        once(_ev: string, fn: () => void) {
          fn();
        },
        on() {},
      };
      req.socket = socket;
      req.emit('socket', socket);
      if (httpsState.mode === 'hang') return;
      const res = new EventEmitter() as EventEmitter & { statusCode: number; resume: () => void; destroy: () => void };
      res.statusCode = httpsState.mode === 'redirect' ? 302 : 200;
      res.resume = () => undefined;
      res.destroy = () => undefined;
      callback(res);
      if (httpsState.mode === 'oversize') {
        res.emit('data', Buffer.alloc(70 * 1024));
        return;
      }
      res.emit('data', Buffer.from('ok'));
      res.emit('end');
    };
    return req;
  },
}));

import {
  deliverPinnedWebhook,
  isBlockedAddress,
  isBlockedIpv4,
  isBlockedIpv6,
  parseIpv6Bytes,
  parseWebhookUrl,
  pinnedLookup,
  resolveWebhookTarget,
  setDnsLookupAllForTests,
} from './sync-ssrf';

afterEach(() => {
  setDnsLookupAllForTests(null);
  httpsState.mode = 'ok';
  httpsState.lastOptions = null;
});

describe('SSRF URL normalization and blocklist', () => {
  it('rejects normalized loopback forms, trailing-dot localhost, IP literals, and non-443 ports', () => {
    expect(parseWebhookUrl('https://2130706433/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://0x7f000001/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://0177.0.0.1/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://127.1/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://[::ffff:7f00:1]/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://[::127.0.0.1]/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://localhost./hook').ok).toBe(false);
    expect(parseWebhookUrl('https://example.com:8443/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://8.8.8.8/hook').ok).toBe(false);
    expect(parseWebhookUrl('http://hooks.example.com/hook').ok).toBe(false);
    expect(parseWebhookUrl('https://hooks.example.com/hook').ok).toBe(true);
  });

  it('blocks required IPv4 and IPv6 ranges including mapped and NAT64 embeddings', () => {
    expect(isBlockedIpv4('192.88.99.1')).toBe(true);
    expect(isBlockedIpv4('255.255.255.255')).toBe(true);
    expect(isBlockedIpv4('8.8.8.8')).toBe(false);
    expect(isBlockedIpv6('2002::1')).toBe(true);
    expect(isBlockedIpv6('2001::1')).toBe(true);
    expect(isBlockedIpv6('100::1')).toBe(true);
    expect(isBlockedIpv6('fec0::1')).toBe(true);
    expect(isBlockedIpv6('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIpv6('64:ff9b::192.168.0.1')).toBe(true);
    expect(isBlockedAddress('10.0.0.1', 4)).toBe(true);
    expect(parseIpv6Bytes('2001:db8::1')?.length).toBe(16);
  });

  it('rejects DNS answers that mix public and private addresses', async () => {
    setDnsLookupAllForTests(async () => [
      { address: '8.8.8.8', family: 4 },
      { address: '10.0.0.9', family: 4 },
    ]);
    await expect(resolveWebhookTarget('https://hooks.example.com/polaris')).resolves.toEqual({
      ok: false,
      reason: 'blocked_address',
    });
  });
});

describe('pinned lookup and delivery', () => {
  it('returns the validated IP for lookup all:true and all:false', () => {
    const lookup = pinnedLookup({ address: '8.8.8.8', family: 4 });
    lookup('hooks.example.com', { all: true }, ((err: unknown, addresses: unknown) => {
      expect(err).toBeNull();
      expect(addresses).toEqual([{ address: '8.8.8.8', family: 4 }]);
    }) as never);
    lookup('hooks.example.com', {}, ((err: unknown, address: unknown, family: unknown) => {
      expect(err).toBeNull();
      expect(address).toBe('8.8.8.8');
      expect(family).toBe(4);
    }) as never);
  });

  it('keeps the original hostname for SNI and treats redirects, oversize bodies, and timeouts as failures', async () => {
    setDnsLookupAllForTests(async () => [{ address: '8.8.8.8', family: 4 }]);
    const target = await resolveWebhookTarget('https://hooks.example.com/polaris?x=1');
    expect(target.ok).toBe(true);
    if (!target.ok) return;

    const ok = await deliverPinnedWebhook({ target, rawBody: '{}', headers: {} });
    expect(ok).toEqual({ ok: true, status: 200 });
    expect(httpsState.lastOptions?.hostname).toBe('hooks.example.com');
    expect(httpsState.lastOptions?.agent).toBe(false);
    expect(httpsState.lastOptions?.port).toBe(443);
    const lookup = httpsState.lastOptions?.lookup as ReturnType<typeof pinnedLookup>;
    lookup('hooks.example.com', { all: true }, ((err: unknown, addresses: unknown) => {
      expect(addresses).toEqual([{ address: '8.8.8.8', family: 4 }]);
    }) as never);

    httpsState.mode = 'redirect';
    await expect(deliverPinnedWebhook({ target, rawBody: '{}', headers: {} })).resolves.toMatchObject({
      ok: false,
      errorClass: 'redirect',
    });

    httpsState.mode = 'oversize';
    await expect(deliverPinnedWebhook({ target, rawBody: '{}', headers: {} })).resolves.toMatchObject({
      ok: false,
      errorClass: 'response_too_large',
    });

    httpsState.mode = 'hang';
    vi.useFakeTimers();
    const pending = deliverPinnedWebhook({ target, rawBody: '{}', headers: {} });
    await vi.advanceTimersByTimeAsync(5000);
    await expect(pending).resolves.toMatchObject({ ok: false, errorClass: 'timeout' });
    vi.useRealTimers();
  });
});
