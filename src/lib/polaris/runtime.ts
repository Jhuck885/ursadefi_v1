import { DEMO_TENANT_ID } from './demo-public';
import { defaultModels, type ModelRunner } from './models';
import { DEMO_POLICY, SEEDED_VELOCITY_MINOR } from './policy';
import { signerFromSeed, type Signer } from './receipt';
import { createMemoryStore, type MemoryStore } from './store';

export type Runtime = {
  store: MemoryStore;
  signer: Signer | null;
  now: () => number;
  models: ModelRunner;
};

const DEMO_SEED = 'polaris-one-demo-signing-seed-v1';

export function createRuntime(options?: {
  seedVelocity?: boolean;
  signer?: Signer | null;
  now?: () => number;
  models?: ModelRunner;
}): Runtime {
  const now = options?.now ?? (() => Date.now());
  let signer: Signer | null;
  if (options && 'signer' in options) signer = options.signer ?? null;
  else if (process.env.POLARIS_SIGNING_SEED === 'disabled') signer = null;
  else signer = signerFromSeed(process.env.POLARIS_SIGNING_SEED || DEMO_SEED);
  const store = createMemoryStore({ seedVelocity: options?.seedVelocity });
  if (options?.seedVelocity !== false) {
    store.record({
      tenantId: DEMO_TENANT_ID,
      vendorId: DEMO_POLICY.vendor_id,
      amountMinor: SEEDED_VELOCITY_MINOR,
      at: now() - 60 * 60 * 1000,
    });
  }
  return { store, signer, now, models: options?.models ?? defaultModels };
}

let current = createRuntime();

export function getPolarisRuntime(): Runtime {
  return current;
}

export function resetPolarisDemo(options?: {
  seedVelocity?: boolean;
  signer?: Signer | null;
  now?: () => number;
  models?: ModelRunner;
}): Runtime {
  current = createRuntime(options);
  return current;
}
