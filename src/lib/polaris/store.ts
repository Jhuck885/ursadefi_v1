import { DEMO_TENANT_ID, VELOCITY_WINDOW_MS } from './demo-public';
import { DEMO_POLICY, SEEDED_VELOCITY_MINOR } from './policy';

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
