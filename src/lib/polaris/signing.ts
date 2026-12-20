import { DEMO_TENANT_ID, SIGNING_KEY_ID } from './demo-public';
import { signerFromSeed, type Signer } from './receipt';

/** Public demo seed. ten_demo always uses this seed and never the production keypair. */
export const DEMO_SIGNING_SEED = 'polaris-one-demo-signing-seed-v1';
export const DEFAULT_PRODUCTION_KEY_ID = 'ed25519_polaris_v1';

export function productionSigningKeyId(): string {
  const configured = (process.env.POLARIS_SIGNING_KEY_ID || '').trim();
  return configured || DEFAULT_PRODUCTION_KEY_ID;
}

export function configuredSigningSeed(): string | null {
  const seed = (process.env.POLARIS_SIGNING_SEED || '').trim();
  if (!seed || seed === 'disabled') return null;
  return seed;
}

export type SignerResolution =
  | { ok: true; signer: Signer | null }
  | { ok: false; error: 'signing_unconfigured'; message: string };

/**
 * Resolves the Ed25519 signer for a tenant. Non-demo tenants never fall back to
 * the public demo seed. Missing production seed fails closed.
 */
export function resolveSignerForTenant(
  tenantId: string,
  override?: { signer?: Signer | null; hasOverride?: boolean },
): SignerResolution {
  if (override?.hasOverride) {
    return { ok: true, signer: override.signer ?? null };
  }
  if (tenantId === DEMO_TENANT_ID) {
    if (process.env.POLARIS_SIGNING_SEED === 'disabled') {
      return { ok: true, signer: null };
    }
    return { ok: true, signer: signerFromSeed(DEMO_SIGNING_SEED, SIGNING_KEY_ID) };
  }
  if (process.env.POLARIS_SIGNING_SEED === 'disabled') {
    return { ok: true, signer: null };
  }
  const configured = configuredSigningSeed();
  if (!configured) {
    return {
      ok: false,
      error: 'signing_unconfigured',
      message: 'Receipt signing is not configured for this tenant.',
    };
  }
  return { ok: true, signer: signerFromSeed(configured, productionSigningKeyId()) };
}

export function publicKeyForId(keyId: string): Signer | null {
  if (keyId === SIGNING_KEY_ID) {
    return signerFromSeed(DEMO_SIGNING_SEED, SIGNING_KEY_ID);
  }
  if (keyId === productionSigningKeyId()) {
    const seed = configuredSigningSeed();
    if (!seed) return null;
    return signerFromSeed(seed, keyId);
  }
  return null;
}
