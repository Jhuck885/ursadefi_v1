import { VELOCITY_WINDOW_MS } from './demo-public';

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

export function createMemoryStore() {
  const seen: SeenInvoice[] = [];
  const velocity: VelocityEvent[] = [];
  const receipts = new Map<string, { expiresAt: number; consumed: boolean; tenantId: string }>();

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
      seen.push(entry);
    },
    usage(tenantId: string, vendorId: string, now: number): Usage {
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
