import { describe, it, expect } from 'vitest';
import { decodeXrpQuote, invoiceDrops, isLateForQuote, makeXrpQuote, XRP_PRICE_WARNING } from '../invoice-xrp-quote';

describe('invoice XRP quote', () => {
  it('drops are rounded up; no price -> null', () => {
    expect(invoiceDrops(2525, 1.4)).toBe(18_035_715);
    expect(invoiceDrops(2525, null)).toBeNull();
    expect(invoiceDrops(0, 1.4)).toBeNull();
  });
  it('5-minute window and round-trip decode; rejects other invoices and junk', () => {
    const q = makeXrpQuote('INV-1', 2525, 1.4, 1_000)!;
    expect(q.expiresAt - q.createdAt).toBe(300_000);
    expect(decodeXrpQuote(JSON.stringify(q), 'INV-1')).toEqual(q);
    expect(decodeXrpQuote(q, 'INV-2')).toBeNull();
    expect(decodeXrpQuote({ ...q, drops: 1.5 }, 'INV-1')).toBeNull();
    expect(decodeXrpQuote({ ...q, kind: 'platform-fee' }, 'INV-1')).toBeNull();
  });
  it('late after expiry + 2 min grace, or unknown time', () => {
    const q = makeXrpQuote('INV-1', 2525, 1.4, 0)!;
    expect(isLateForQuote(q, q.expiresAt + 120_000)).toBe(false);
    expect(isLateForQuote(q, q.expiresAt + 120_001)).toBe(true);
    expect(isLateForQuote(q, null)).toBe(true);
  });
  it('warning text', () => {
    expect(XRP_PRICE_WARNING()).toBe("XRP's price moves; this amount is locked for 5 minutes. For a stable amount, pay in RLUSD (recommended).");
  });
});
