import { afterEach, describe, expect, it } from 'vitest';
import { effectiveRlusdIssuer } from '../dal/verify-payload';
import { RLUSD_ISSUER, RLUSD_TESTNET_ISSUER } from '../stablecoins';

const OVERRIDE = 'rP5pR8bSkejhQj8NetaTF1GqxA2LyWv9HH';
const KEYS = ['URSA_TESTNET_RLUSD_ISSUER', 'XRPL_NETWORK', 'VERCEL_ENV'] as const;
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

describe('effectiveRlusdIssuer (network-keyed testnet)', () => {
  it('unset on mainnet (default) gives RLUSD_ISSUER', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', undefined);
    setEnv('XRPL_NETWORK', undefined);
    setEnv('VERCEL_ENV', undefined);
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('override on mainnet is ignored', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', OVERRIDE);
    setEnv('XRPL_NETWORK', 'mainnet');
    setEnv('VERCEL_ENV', 'development');
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('override with VERCEL_ENV=production is ignored even on testnet', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', OVERRIDE);
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', 'production');
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('override with VERCEL_ENV unset fails closed even on testnet', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', OVERRIDE);
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', undefined);
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('override with empty VERCEL_ENV fails closed even on testnet', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', OVERRIDE);
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', '');
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('testnet + development without override gives Ripple testnet issuer', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', undefined);
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', 'development');
    expect(effectiveRlusdIssuer()).toBe(RLUSD_TESTNET_ISSUER);
  });

  it('testnet + preview with override gives the labeled test issuer', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', OVERRIDE);
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', 'preview');
    expect(effectiveRlusdIssuer()).toBe(OVERRIDE);
  });

  it('invalid override on gated testnet falls back to Ripple testnet issuer', () => {
    setEnv('URSA_TESTNET_RLUSD_ISSUER', 'not-an-address');
    setEnv('XRPL_NETWORK', 'testnet');
    setEnv('VERCEL_ENV', 'development');
    expect(effectiveRlusdIssuer()).toBe(RLUSD_TESTNET_ISSUER);
  });
});
