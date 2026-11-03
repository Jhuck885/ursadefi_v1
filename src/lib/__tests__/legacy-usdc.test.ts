import { describe, it, expect } from 'vitest';
import { SETTLEMENT_ASSETS } from '../stablecoins';
import { isLegacyUsdcInvoice, LEGACY_USDC_UNPAID_MESSAGE } from '../legacy-usdc';

describe('USDC drop (VERT 2026-11-03)', () => {
  it('SETTLEMENT_ASSETS is RLUSD and XRP only', () => {
    expect(SETTLEMENT_ASSETS).toEqual(['RLUSD', 'XRP']);
    expect(SETTLEMENT_ASSETS).not.toContain('USDC');
  });

  it('detects legacy unpaid USDC invoices and keeps a clear unpaid message', () => {
    expect(isLegacyUsdcInvoice({ currency: 'USDC' })).toBe(true);
    expect(isLegacyUsdcInvoice({ settlement_rail: 'xrpl_usdc' })).toBe(true);
    expect(isLegacyUsdcInvoice({ currency: 'RLUSD' })).toBe(false);
    expect(isLegacyUsdcInvoice({ currency: 'USD' })).toBe(false);
    expect(LEGACY_USDC_UNPAID_MESSAGE).toMatch(/USDC is no longer accepted/);
    expect(LEGACY_USDC_UNPAID_MESSAGE).toMatch(/RLUSD/);
    expect(LEGACY_USDC_UNPAID_MESSAGE).toMatch(/XRP/);
  });
});
