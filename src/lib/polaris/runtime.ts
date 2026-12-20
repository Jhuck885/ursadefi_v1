import { DEMO_TENANT_ID } from './demo-public';
import { defaultModels, type ModelRunner } from './models';
import type { SingleAiModelCall } from './pdf-ai';
import { DEMO_POLICY, loadPolicy, SEEDED_VELOCITY_MINOR, type Policy } from './policy';
import type { Signer } from './receipt';
import { resolveSignerForTenant } from './signing';
import { createMemoryStore, type MemoryStore } from './store';

export type PolicyLoader = (tenantId: string, policyId: string) => Promise<Policy | null>;

export type Runtime = {
  store: MemoryStore;
  signer: Signer | null;
  signerOverride: boolean;
  now: () => number;
  models: ModelRunner;
  hasCustomModels: boolean;
  aiRunner?: SingleAiModelCall;
  policyLoader: PolicyLoader;
};

export function createRuntime(options?: {
  seedVelocity?: boolean;
  signer?: Signer | null;
  now?: () => number;
  models?: ModelRunner;
  aiRunner?: SingleAiModelCall;
  policyLoader?: PolicyLoader;
}): Runtime {
  const now = options?.now ?? (() => Date.now());
  const signerOverride = Boolean(options && 'signer' in options);
  let signer: Signer | null;
  if (signerOverride) signer = options?.signer ?? null;
  else {
    const resolved = resolveSignerForTenant(DEMO_TENANT_ID);
    signer = resolved.ok ? resolved.signer : null;
  }
  const store = createMemoryStore({ seedVelocity: options?.seedVelocity });
  if (options?.seedVelocity !== false) {
    store.record({
      tenantId: DEMO_TENANT_ID,
      vendorId: DEMO_POLICY.vendor_id,
      amountMinor: SEEDED_VELOCITY_MINOR,
      at: now() - 60 * 60 * 1000,
    });
  }
  return {
    store,
    signer,
    signerOverride,
    now,
    models: options?.models ?? defaultModels,
    hasCustomModels: Boolean(options?.models),
    aiRunner: options?.aiRunner,
    policyLoader: options?.policyLoader ?? loadPolicy,
  };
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
  aiRunner?: SingleAiModelCall;
  policyLoader?: PolicyLoader;
}): Runtime {
  current = createRuntime(options);
  return current;
}

export function runtimeForTenant(tenantId: string, base: Runtime = getPolarisRuntime()): Runtime | null {
  const resolved = resolveSignerForTenant(tenantId, {
    hasOverride: base.signerOverride,
    signer: base.signer,
  });
  if (!resolved.ok) return null;
  return { ...base, signer: resolved.signer };
}
