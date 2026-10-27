import { afterEach, describe, expect, it } from 'vitest';
import { effectiveRlusdIssuer } from '../dal/verify-payload';
import { RLUSD_ISSUER } from '../stablecoins';

const OVERRIDE = 'rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe';

const KEYS = ['URSA_TESTNET_RLUSD_ISSUER', 'XRPL_NETWORK', 'VERCEL_ENV'] as const;

afterEach(() => {
  for (const k of KEYS) delete process.env[k];
});

describe('effectiveRlusdIssuer (test-only env override)', () => {
  it('unset gives RLUSD_ISSUER', () => {
    delete process.env.URSA_TESTNET_RLUSD_ISSUER;
    delete process.env.XRPL_NETWORK;
    delete process.env.VERCEL_ENV;
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('set on mainnet gives RLUSD_ISSUER', () => {
    process.env.URSA_TESTNET_RLUSD_ISSUER = OVERRIDE;
    process.env.XRPL_NETWORK = 'mainnet';
    delete process.env.VERCEL_ENV;
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('set with VERCEL_ENV=production gives RLUSD_ISSUER', () => {
    process.env.URSA_TESTNET_RLUSD_ISSUER = OVERRIDE;
    process.env.XRPL_NETWORK = 'testnet';
    process.env.VERCEL_ENV = 'production';
    expect(effectiveRlusdIssuer()).toBe(RLUSD_ISSUER);
  });

  it('set on testnet outside production gives the override', () => {
    process.env.URSA_TESTNET_RLUSD_ISSUER = OVERRIDE;
    process.env.XRPL_NETWORK = 'testnet';
    delete process.env.VERCEL_ENV;
    expect(effectiveRlusdIssuer()).toBe(OVERRIDE);
  });
});
