import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));

import { deriveBip84Address, parseWatchOnlyXpub, ripemd160 } from '../btc/xpub';
import { getBtcUsdSpot, resetBtcPriceCacheForTests, satsForUsdCents } from '../btc/quote';
import { checkBtcAddressPayment } from '../btc/mempool';

// Official BIP84 account 0 test vector:
// mnemonic: "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"
// m/84'/0'/0'
const BIP84_ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const BIP84_ZPRV =
  'zprvAdG4iTXWBoARxkkzNpNh8r6Qag3irQB8PzEMkAFeTRXxHpbF9z4QgEvBRmfvqWvGp42t42nvgGpNgYSJA9iefm1yYNZKEm7z6qUWCroSQnE';

describe('btc/xpub BIP84 derivation', () => {
  it('matches standard RIPEMD-160 test vectors', () => {
    expect(Buffer.from(ripemd160(new Uint8Array())).toString('hex')).toBe('9c1185a5c5e9fc54612808977ee8f548b2258d31');
    expect(Buffer.from(ripemd160(Buffer.from('abc'))).toString('hex')).toBe('8eb208f7e05d987a9b044a8e98c6b087f15a0bfc');
  });

  it('derives official BIP84 m/84\'/0\'/0\'/0/0 and /0/1 addresses exactly', () => {
    expect(deriveBip84Address(BIP84_ZPUB, 0)).toEqual({
      address: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
      network: 'mainnet',
    });
    expect(deriveBip84Address(BIP84_ZPUB, 1)).toEqual({
      address: 'bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g',
      network: 'mainnet',
    });
  });

  it('rejects private extended keys and corrupted checksums', () => {
    expect(() => parseWatchOnlyXpub(BIP84_ZPRV)).toThrow(/Unsupported/);
    expect(() => parseWatchOnlyXpub(`${BIP84_ZPUB.slice(0, -1)}A`)).toThrow(/checksum/i);
  });
});

describe('btc/quote', () => {
  beforeEach(() => resetBtcPriceCacheForTests());

  it('computes exact integer satoshis rounded up', () => {
    expect(satsForUsdCents(5025, 100_000)).toBe(50_250);
    expect(satsForUsdCents(2513, 100_000)).toBe(25_130);
  });

  it('fails closed when venues diverge > 2%', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('coinbase')) return new Response(JSON.stringify({ data: { amount: '100000' } }), { status: 200 });
      return new Response(JSON.stringify({ result: { XXBTZUSD: { c: ['105000', '1'] } } }), { status: 200 });
    });
    expect(await getBtcUsdSpot(fetchMock as unknown as typeof fetch)).toBeNull();
  });

  it('returns midpoint when Coinbase and Kraken agree within 2%', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('coinbase')) return new Response(JSON.stringify({ data: { amount: '100000' } }), { status: 200 });
      return new Response(JSON.stringify({ result: { XXBTZUSD: { c: ['100200', '1'] } } }), { status: 200 });
    });
    expect(await getBtcUsdSpot(fetchMock as unknown as typeof fetch)).toBe(100_100);
  });
});

describe('btc/mempool verification', () => {
  const addr = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';

  it('detects unconfirmed mempool tx as pending and confirmed tx as paid', async () => {
    const unconfFetch = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.endsWith('/blocks/tip/height')) return new Response('875000', { status: 200 });
      return new Response(
        JSON.stringify([
          {
            txid: 'a'.repeat(64),
            status: { confirmed: false },
            vout: [{ scriptpubkey_address: addr, value: 50_250 }],
          },
        ]),
        { status: 200 },
      );
    });
    const pending = await checkBtcAddressPayment({
      address: addr,
      network: 'mainnet',
      requiredSats: 50_250,
      minConfirmations: 1,
      fetchImpl: unconfFetch as unknown as typeof fetch,
    });
    expect(pending.paid).toBe(false);
    if (!pending.paid) expect(pending.pending).toBe(true);

    const confFetch = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.endsWith('/blocks/tip/height')) return new Response('875000', { status: 200 });
      return new Response(
        JSON.stringify([
          {
            txid: 'b'.repeat(64),
            status: { confirmed: true, block_height: 875000 },
            vout: [{ scriptpubkey_address: addr, value: 50_250 }],
          },
        ]),
        { status: 200 },
      );
    });
    const paid = await checkBtcAddressPayment({
      address: addr,
      network: 'mainnet',
      requiredSats: 50_250,
      minConfirmations: 1,
      fetchImpl: confFetch as unknown as typeof fetch,
    });
    expect(paid).toEqual({
      paid: true,
      txid: 'b'.repeat(64),
      confirmations: 1,
      receivedSats: 50_250,
    });
  });

  it('reports underpaid transactions clearly', async () => {
    const shortFetch = vi.fn(async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.endsWith('/blocks/tip/height')) return new Response('875000', { status: 200 });
      return new Response(
        JSON.stringify([
          {
            txid: 'c'.repeat(64),
            status: { confirmed: true, block_height: 875000 },
            vout: [{ scriptpubkey_address: addr, value: 40_000 }],
          },
        ]),
        { status: 200 },
      );
    });
    const res = await checkBtcAddressPayment({
      address: addr,
      network: 'mainnet',
      requiredSats: 50_250,
      minConfirmations: 1,
      fetchImpl: shortFetch as unknown as typeof fetch,
    });
    expect(res.paid).toBe(false);
    if (!res.paid) {
      expect(res.reason).toBe('underpaid');
      expect(res.shortSats).toBe(10_250);
    }
  });
});
