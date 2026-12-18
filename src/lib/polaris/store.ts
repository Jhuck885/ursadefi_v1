import type { SupabaseClient } from '@supabase/supabase-js';
import { DEMO_TENANT_ID, VELOCITY_WINDOW_MS } from './demo-public';
import { DEMO_POLICY, SEEDED_VELOCITY_MINOR } from './policy';
import { polarisAdminClient } from './supabase';
import type { Receipt } from './types';

export type SeenInvoice = {
  tenantId: string;
  vendorId: string;
  invoiceNumberNorm: string;
  invoiceHash: string;
  firstSeenAt: number;
  jti: string;
};

export type VelocityEvent = {
  tenantId: string;
  vendorId: string;
  amountMinor: number;
  at: number;
};

export type Usage = {
  tenantSpend: number;
  tenantCount: number;
  vendorSpend: number;
  vendorCount: number;
};

export interface PolarisStore {
  findDuplicate(
    tenantId: string,
    vendorId: string,
    invoiceNumberNorm: string,
    invoiceHash: string,
  ): Promise<SeenInvoice | null>;
  findDuplicateByHash(tenantId: string, invoiceHash: string): Promise<SeenInvoice | null>;
  usage(tenantId: string, vendorId: string, now: number): Promise<Usage>;
  recordPass(args: {
    receipt: Receipt;
    vendorId: string;
    invoiceNumberNorm: string;
    now: number;
    storeScope: string;
  }): Promise<{ ok: true } | { ok: false; duplicate: SeenInvoice | null }>;
  saveReceipt(args: {
    receipt: Receipt;
    vendorId: string;
    invoiceNumberNorm: string;
    storeScope: string;
  }): Promise<void>;
  consume(jti: string, now: number, tenantId: string): Promise<'ok' | 'missing' | 'used' | 'expired'>;
}

export class PolarisStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolarisStoreError';
  }
}

export type MemoryStore = ReturnType<typeof createMemoryStore>;

const MAX_DEMO_SCOPES = 500;

export function createMemoryStore(options?: { seedVelocity?: boolean }) {
  const seen: SeenInvoice[] = [];
  const velocity: VelocityEvent[] = [];
  const receipts = new Map<string, { expiresAt: number; consumed: boolean; tenantId: string }>();
  const seededScopes = new Set<string>();
  const demoScopeOrder: string[] = [];

  const evictOldestDemoIfNeeded = () => {
    while (demoScopeOrder.length > MAX_DEMO_SCOPES) {
      const oldest = demoScopeOrder.shift();
      if (!oldest) break;
      seededScopes.delete(oldest);
      for (let i = seen.length - 1; i >= 0; i -= 1) {
        if (seen[i].tenantId === oldest) seen.splice(i, 1);
      }
      for (let i = velocity.length - 1; i >= 0; i -= 1) {
        if (velocity[i].tenantId === oldest) velocity.splice(i, 1);
      }
      for (const [key, val] of receipts.entries()) {
        if (val.tenantId === oldest) receipts.delete(key);
      }
    }
  };

  const ensureDemoScope = (scope: string, now: number) => {
    if (!scope.startsWith(`${DEMO_TENANT_ID}:`)) return;
    if (seededScopes.has(scope)) return;
    seededScopes.add(scope);
    demoScopeOrder.push(scope);
    evictOldestDemoIfNeeded();
    if (options?.seedVelocity !== false) {
      velocity.push({
        tenantId: scope,
        vendorId: DEMO_POLICY.vendor_id,
        amountMinor: SEEDED_VELOCITY_MINOR,
        at: now - 60 * 60 * 1000,
      });
    }
  };

  return {
    findDuplicate(tenantId: string, vendorId: string, invoiceNumberNorm: string, invoiceHash: string): SeenInvoice | null {
      return (
        seen.find(
          (entry) =>
            entry.tenantId === tenantId &&
            ((entry.vendorId === vendorId && entry.invoiceNumberNorm === invoiceNumberNorm) || entry.invoiceHash === invoiceHash),
        ) ?? null
      );
    },
    findDuplicateByHash(tenantId: string, invoiceHash: string): SeenInvoice | null {
      return seen.find((entry) => entry.tenantId === tenantId && entry.invoiceHash === invoiceHash) ?? null;
    },
    remember(entry: SeenInvoice) {
      ensureDemoScope(entry.tenantId, entry.firstSeenAt);
      seen.push(entry);
    },
    usage(tenantId: string, vendorId: string, now: number): Usage {
      ensureDemoScope(tenantId, now);
      const cutoff = now - VELOCITY_WINDOW_MS;
      let tenantSpend = 0;
      let tenantCount = 0;
      let vendorSpend = 0;
      let vendorCount = 0;
      for (const event of velocity) {
        if (event.tenantId !== tenantId || event.at < cutoff) continue;
        tenantSpend += event.amountMinor;
        tenantCount += 1;
        if (event.vendorId === vendorId) {
          vendorSpend += event.amountMinor;
          vendorCount += 1;
        }
      }
      return { tenantSpend, tenantCount, vendorSpend, vendorCount };
    },
    record(event: VelocityEvent) {
      ensureDemoScope(event.tenantId, event.at);
      velocity.push(event);
    },
    saveReceipt(jti: string, expiresAt: number, tenantId: string) {
      receipts.set(jti, { expiresAt, consumed: false, tenantId });
    },
    consume(jti: string, now: number, tenantId: string): 'ok' | 'missing' | 'used' | 'expired' {
      const receipt = receipts.get(jti);
      if (!receipt || receipt.tenantId !== tenantId) return 'missing';
      if (now >= receipt.expiresAt) return 'expired';
      if (receipt.consumed) return 'used';
      receipt.consumed = true;
      return 'ok';
    },
  };
}

/** Adapts the synchronous in-memory demo store to the async PolarisStore interface. */
export function asAsyncStore(memory: MemoryStore): PolarisStore {
  return {
    async findDuplicate(tenantId, vendorId, invoiceNumberNorm, invoiceHash) {
      return memory.findDuplicate(tenantId, vendorId, invoiceNumberNorm, invoiceHash);
    },
    async findDuplicateByHash(tenantId, invoiceHash) {
      return memory.findDuplicateByHash(tenantId, invoiceHash);
    },
    async usage(tenantId, vendorId, now) {
      return memory.usage(tenantId, vendorId, now);
    },
    async recordPass({ receipt, vendorId, invoiceNumberNorm, now, storeScope }) {
      const existing = memory.findDuplicate(storeScope, vendorId, invoiceNumberNorm, receipt.invoice_hash);
      if (existing) return { ok: false, duplicate: existing };
      memory.remember({
        tenantId: storeScope,
        vendorId,
        invoiceNumberNorm,
        invoiceHash: receipt.invoice_hash,
        firstSeenAt: now,
        jti: receipt.jti,
      });
      memory.record({
        tenantId: storeScope,
        vendorId,
        amountMinor: receipt.amount_minor,
        at: now,
      });
      if (receipt.ed25519_signature) {
        memory.saveReceipt(receipt.jti, Date.parse(receipt.expires_at), storeScope);
      }
      return { ok: true };
    },
    async saveReceipt({ receipt, storeScope }) {
      if (receipt.ed25519_signature) {
        memory.saveReceipt(receipt.jti, Date.parse(receipt.expires_at), storeScope);
      }
    },
    async consume(jti, now, tenantId) {
      return memory.consume(jti, now, tenantId);
    },
  };
}

function mapSeenRow(row: {
  tenant_id: string;
  vendor_id: string;
  invoice_number_norm: string;
  invoice_hash: string;
  created_at: string;
  jti: string;
}): SeenInvoice {
  return {
    tenantId: row.tenant_id,
    vendorId: row.vendor_id,
    invoiceNumberNorm: row.invoice_number_norm,
    invoiceHash: row.invoice_hash,
    firstSeenAt: Date.parse(row.created_at),
    jti: row.jti,
  };
}

/**
 * Postgres-backed store for tenant verification receipts, atomic duplicate locks,
 * single-use receipt consumption, and 24h rolling velocity ledger.
 */
export function createPostgresStore(clientOverride?: SupabaseClient): PolarisStore {
  const db = (): SupabaseClient => {
    const client = clientOverride ?? polarisAdminClient();
    if (!client) throw new PolarisStoreError('Polaris Postgres store is not configured.');
    return client;
  };

  const findPassByNumber = async (
    client: SupabaseClient,
    tenantId: string,
    vendorId: string,
    invoiceNumberNorm: string,
  ): Promise<SeenInvoice | null> => {
    if (!vendorId || !invoiceNumberNorm) return null;
    const { data, error } = await client
      .from('polaris_receipts')
      .select('tenant_id, vendor_id, invoice_number_norm, invoice_hash, created_at, jti')
      .eq('tenant_id', tenantId)
      .eq('verdict', 'PASS')
      .eq('vendor_id', vendorId)
      .eq('invoice_number_norm', invoiceNumberNorm)
      .limit(1)
      .maybeSingle();
    if (error) throw new PolarisStoreError('Duplicate invoice lookup failed.');
    return data ? mapSeenRow(data) : null;
  };

  const findPassByHash = async (
    client: SupabaseClient,
    tenantId: string,
    invoiceHash: string,
  ): Promise<SeenInvoice | null> => {
    const { data, error } = await client
      .from('polaris_receipts')
      .select('tenant_id, vendor_id, invoice_number_norm, invoice_hash, created_at, jti')
      .eq('tenant_id', tenantId)
      .eq('verdict', 'PASS')
      .eq('invoice_hash', invoiceHash)
      .limit(1)
      .maybeSingle();
    if (error) throw new PolarisStoreError('Duplicate hash lookup failed.');
    return data ? mapSeenRow(data) : null;
  };

  return {
    async findDuplicate(tenantId, vendorId, invoiceNumberNorm, invoiceHash) {
      const client = db();
      const [byNumber, byHash] = await Promise.all([
        findPassByNumber(client, tenantId, vendorId, invoiceNumberNorm),
        findPassByHash(client, tenantId, invoiceHash),
      ]);
      return byNumber ?? byHash;
    },

    async findDuplicateByHash(tenantId, invoiceHash) {
      return findPassByHash(db(), tenantId, invoiceHash);
    },

    async usage(tenantId, vendorId, now) {
      const client = db();
      const cutoffIso = new Date(now - VELOCITY_WINDOW_MS).toISOString();
      const { data, error } = await client
        .from('polaris_velocity_ledger')
        .select('vendor_id, amount_minor')
        .eq('tenant_id', tenantId)
        .gte('created_at', cutoffIso)
        .limit(10000);
      if (error) throw new PolarisStoreError('Velocity lookup failed.');

      let tenantSpend = 0;
      let tenantCount = 0;
      let vendorSpend = 0;
      let vendorCount = 0;
      for (const row of data ?? []) {
        const amount = Number(row.amount_minor);
        if (!Number.isSafeInteger(amount) || amount < 0) continue;
        tenantSpend += amount;
        tenantCount += 1;
        if (row.vendor_id === vendorId) {
          vendorSpend += amount;
          vendorCount += 1;
        }
      }
      return { tenantSpend, tenantCount, vendorSpend, vendorCount };
    },

    async recordPass({ receipt, vendorId, invoiceNumberNorm, storeScope }) {
      const client = db();
      const { error: recError } = await client.from('polaris_receipts').insert({
        jti: receipt.jti,
        verdict_id: receipt.verdict_id,
        tenant_id: storeScope,
        policy_id: receipt.policy_id,
        policy_hash: receipt.policy_hash,
        vendor_id: vendorId,
        invoice_number_norm: invoiceNumberNorm,
        invoice_hash: receipt.invoice_hash,
        verdict: receipt.verdict,
        amount_minor: receipt.amount_minor,
        currency: receipt.currency,
        payout_destination: receipt.payout_destination,
        key_id: receipt.key_id ?? null,
        receipt_json: receipt,
        created_at: receipt.signed_at,
        expires_at: receipt.expires_at,
      });

      if (recError) {
        if (recError.code === '23505') {
          const [byNumber, byHash] = await Promise.all([
            findPassByNumber(client, storeScope, vendorId, invoiceNumberNorm),
            findPassByHash(client, storeScope, receipt.invoice_hash),
          ]);
          return { ok: false, duplicate: byNumber ?? byHash };
        }
        throw new PolarisStoreError('Receipt persistence failed.');
      }

      const { error: velError } = await client.from('polaris_velocity_ledger').insert({
        tenant_id: storeScope,
        vendor_id: vendorId,
        jti: receipt.jti,
        amount_minor: receipt.amount_minor,
        created_at: receipt.signed_at,
      });

      if (velError) {
        await client.from('polaris_receipts').delete().eq('jti', receipt.jti);
        throw new PolarisStoreError('Velocity ledger persistence failed.');
      }

      return { ok: true };
    },

    async saveReceipt({ receipt, vendorId, invoiceNumberNorm, storeScope }) {
      const client = db();
      const { error } = await client.from('polaris_receipts').insert({
        jti: receipt.jti,
        verdict_id: receipt.verdict_id,
        tenant_id: storeScope,
        policy_id: receipt.policy_id,
        policy_hash: receipt.policy_hash,
        vendor_id: vendorId,
        invoice_number_norm: invoiceNumberNorm,
        invoice_hash: receipt.invoice_hash,
        verdict: receipt.verdict,
        amount_minor: receipt.amount_minor,
        currency: receipt.currency,
        payout_destination: receipt.payout_destination,
        key_id: receipt.key_id ?? null,
        receipt_json: receipt,
        created_at: receipt.signed_at,
        expires_at: receipt.expires_at,
      });
      if (error) throw new PolarisStoreError('Audit receipt persistence failed.');
    },

    async consume(jti, now, tenantId) {
      const client = db();
      const nowIso = new Date(now).toISOString();
      const { data: updated, error: updError } = await client
        .from('polaris_receipts')
        .update({ consumed_at: nowIso })
        .eq('jti', jti)
        .eq('tenant_id', tenantId)
        .is('consumed_at', null)
        .gt('expires_at', nowIso)
        .select('jti')
        .maybeSingle();

      if (updError) throw new PolarisStoreError('Receipt consume update failed.');
      if (updated) return 'ok';

      const { data: existing, error: selError } = await client
        .from('polaris_receipts')
        .select('consumed_at, expires_at')
        .eq('jti', jti)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (selError) throw new PolarisStoreError('Receipt consume lookup failed.');
      if (!existing) return 'missing';
      if (existing.consumed_at) return 'used';
      return 'expired';
    },
  };
}
