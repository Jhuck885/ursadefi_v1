import { describe, it, expect } from 'vitest';
import {
  calcPlatformFee,
  validateInvoiceAmount,
  PLATFORM_FEE_RATE,
  PLATFORM_FEE_PERCENT_LABEL,
  MIN_INVOICE_AMOUNT_USD,
} from './constants';
import { PLATFORM_FEE_BPS, feeCents } from './money';
import * as constants from './constants';

/** Expected fee USD for a whole-dollar subtotal, derived from the shared rate (not hardcoded %). */
function expectedFeeUsd(subtotalUsd: number): number {
  return feeCents(Math.round(subtotalUsd * 100)) / 100;
}

describe('calcPlatformFee (rate from PLATFORM_FEE_RATE, no minimum fee)', () => {
  it('rate constant stays in sync with BPS and has no fee floor', () => {
    expect(PLATFORM_FEE_RATE).toBe(0.005);
    expect(PLATFORM_FEE_RATE).toBeGreaterThan(0);
    expect(PLATFORM_FEE_RATE).toBeLessThan(1);
    expect(PLATFORM_FEE_BPS).toBe(Math.round(PLATFORM_FEE_RATE * 10_000));
    expect(PLATFORM_FEE_PERCENT_LABEL).toBe('0.5%');
    expect(Number.parseFloat(PLATFORM_FEE_PERCENT_LABEL)).toBeCloseTo(PLATFORM_FEE_RATE * 100, 8);
    expect((constants as Record<string, unknown>).MIN_PLATFORM_FEE_USD).toBeUndefined();
  });
  // After #52: $25 → $0.13 (half-up from $0.125)
  it('$25 -> $0.13 (half-up from $0.125)', () => expect(calcPlatformFee(25)).toBe(0.13));
  it('$25 -> rate × $25 (cent rounding)', () => expect(calcPlatformFee(25)).toBe(expectedFeeUsd(25)));
  it('$100 -> rate × $100', () => expect(calcPlatformFee(100)).toBe(expectedFeeUsd(100)));
  it('$1,000 -> rate × $1,000', () => expect(calcPlatformFee(1000)).toBe(expectedFeeUsd(1000)));
  it('$123.45 -> rate × $123.45 (cent rounding)', () => expect(calcPlatformFee(123.45)).toBe(expectedFeeUsd(123.45)));
  it('$10 -> rate × $10 (no floor)', () => expect(calcPlatformFee(10)).toBe(expectedFeeUsd(10)));
  it('0 / negative / NaN -> 0', () => {
    expect(calcPlatformFee(0)).toBe(0);
    expect(calcPlatformFee(-5)).toBe(0);
    expect(calcPlatformFee(NaN)).toBe(0);
  });
});

describe('validateInvoiceAmount (min $25 subtotal)', () => {
  it('min is 25', () => expect(MIN_INVOICE_AMOUNT_USD).toBe(25));
  it('accepts $25, $100, $1,000', () => {
    expect(validateInvoiceAmount(25)).toBeNull();
    expect(validateInvoiceAmount(100)).toBeNull();
    expect(validateInvoiceAmount(1000)).toBeNull();
  });
  it('rejects $24.99', () => expect(validateInvoiceAmount(24.99)).toMatch(/Minimum invoice amount is \$25/));
  it('rejects 0, negative, NaN', () => {
    expect(validateInvoiceAmount(0)).not.toBeNull();
    expect(validateInvoiceAmount(-5)).not.toBeNull();
    expect(validateInvoiceAmount(NaN)).not.toBeNull();
  });
});
