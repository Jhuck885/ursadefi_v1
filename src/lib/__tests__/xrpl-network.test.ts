import { describe, it, expect, afterEach } from 'vitest';
import { parseXrplNetwork, getXrplNetworkConfig, serverXrplNetwork, publicXrplNetwork, explorerAccountUrl, isNonProdTestnetEnv } from '../xrpl-network';

const KEYS = ['XRPL_NETWORK', 'NEXT_PUBLIC_XRPL_NETWORK', 'VERCEL_ENV'] as const;
const saved: Record<string, string | undefined> = {};

afterEach(() => {
  for (const k of KEYS) {
    if (k in saved) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k]!;
      delete saved[k];
    } else {
      delete process.env[k];
    }
  }
});

function setEnv(k: (typeof KEYS)[number], v: string | undefined) {
  if (!(k in saved)) saved[k] = process.env[k];
  if (v === undefined) delete process.env[k];
  else process.env[k] = v;
}

describe('xrpl-network', () => {
  it('defaults to mainnet', () => {
    expect(parseXrplNetwork(undefined)).toBe('mainnet');
    setEnv('XRPL_NETWORK', undefined);
    setEnv('VERCEL_ENV', undefined);
    expect(serverXrplNetwork().nodeUrl).toBe('wss://xrplcluster.com');
  });
  it('mainnet config', () => {
    const c = getXrplNetworkConfig('mainnet');
    expect(c.label).toBe('XRPL Mainnet');
    expect(explorerAccountUrl(c, 'rABC')).toBe('https://bithomp.com/explorer/rABC');
  });
  it('testnet RPC only when VERCEL_ENV is set and not production', () => {
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', 'development');
    const c = serverXrplNetwork();
    expect(c.nodeUrl).toBe('wss://testnet.xrpl-labs.com');
    expect(c.rpcUrl).toBe('https://testnet.xrpl-labs.com/');
    expect(c.explorerBase).toBe('https://test.bithomp.com/explorer');
    expect(c.label).toBe('XRPL Testnet');
  });
  it('XRPL_NETWORK=testnet with VERCEL_ENV unset fails closed to mainnet RPC', () => {
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', undefined);
    const c = serverXrplNetwork();
    expect(c.network).toBe('mainnet');
    expect(c.rpcUrl).toBe('https://xrplcluster.com');
  });
  it('XRPL_NETWORK=testnet with VERCEL_ENV=production fails closed to mainnet RPC', () => {
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', 'production');
    const c = serverXrplNetwork();
    expect(c.network).toBe('mainnet');
    expect(c.rpcUrl).toBe('https://xrplcluster.com');
  });
  it('rejects invalid server value, public falls back to mainnet', () => {
    setEnv('XRPL_NETWORK', 'devnet');
    setEnv('VERCEL_ENV', 'development');
    expect(() => serverXrplNetwork()).toThrow(/XRPL_NETWORK/);
    setEnv('NEXT_PUBLIC_XRPL_NETWORK', 'devnet');
    expect(publicXrplNetwork().network).toBe('mainnet');
  });
  it('isNonProdTestnetEnv requires set non-production VERCEL_ENV + testnet', () => {
    expect(isNonProdTestnetEnv(undefined, 'testnet')).toBe(false);
    expect(isNonProdTestnetEnv('', 'testnet')).toBe(false);
    expect(isNonProdTestnetEnv('production', 'testnet')).toBe(false);
    expect(isNonProdTestnetEnv('development', 'mainnet')).toBe(false);
    expect(isNonProdTestnetEnv('development', 'testnet')).toBe(true);
    expect(isNonProdTestnetEnv('preview', 'testnet')).toBe(true);
  });
});
