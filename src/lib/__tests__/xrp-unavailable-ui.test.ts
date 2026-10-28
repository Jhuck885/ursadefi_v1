import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { XRP_UNAVAILABLE_MESSAGE } from '../invoice-xrp-quote';

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');

describe('pay page RLUSD-only when XRP quote refused', () => {
  const btn = read('components/invoice/PayInvoiceButton.tsx');
  const pay = read('app/pay/[invoiceId]/PayPageClient.tsx');

  it('shows only RLUSD and the plain fallback line when xrpAvailable is false', () => {
    expect(btn).toContain('XRP_UNAVAILABLE_MESSAGE');
    expect(btn).toContain('data-testid="xrp-unavailable"');
    expect(btn).toMatch(/\{XRP_UNAVAILABLE_MESSAGE\}/);
    expect(XRP_UNAVAILABLE_MESSAGE).toBe(
      "XRP isn't available for this invoice right now. Pay in RLUSD.",
    );
    // Should: static RLUSD label (no single-option dropdown) when XRP unavailable
    expect(btn).toContain('data-testid="pay-asset-label"');
    expect(btn).toMatch(/offerXrp \? \([\s\S]*data-testid="pay-asset"/);
    expect(btn).toMatch(/: \(\s*<span[\s\S]*data-testid="pay-asset-label"/);
  });

  it('PayPageClient passes xrpAvailable from the pay invoice API (fail closed)', () => {
    expect(pay).toMatch(/xrpAvailable=\{view\.xrpAvailable === true\}/);
  });
});
