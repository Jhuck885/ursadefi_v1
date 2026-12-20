import type { PolarisAuthContext } from './auth';
import type { Runtime } from './runtime';
import { asAsyncStore, createDemoPostgresStore, createPostgresStore, type PolarisStore } from './store';
import { polarisAdminClient } from './supabase';

/** Selects durable Postgres stores when configured, otherwise the in-memory demo store. */
export function storeForAuth(auth: PolarisAuthContext, runtime: Runtime): PolarisStore {
  if (auth.mode === 'tenant') return createPostgresStore();
  if (polarisAdminClient()) return createDemoPostgresStore();
  return asAsyncStore(runtime.store);
}
