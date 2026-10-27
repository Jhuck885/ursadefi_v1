import { describe, it, expect } from 'vitest';
import {
  calcPlatformFee,
  validateInvoiceAmount,
  PLATFORM_FEE_RATE,
  PLATFORM_FEE_PERCENT_LABEL,
  MIN_INVOICE_AMOUNT_USD,
} from './constants';
import * as constants from './constants';

describe('calcPlatformFee (0.5%, no minimum fee)', () => {
  it('uses 0.5% and has no fee floor', () => {
    expect(PLATFORM_FEE_RATE).toBe(0.005);
    expect(PLATFORM_FEE_PERCENT_LABEL).toBe('0.5%');
    expect((constants as Record<string, unknown>).MIN_PLATFORM_FEE_USD).toBeUndefined();
  });
  // half-up: $25 raw fee $0.125 → $0.13
  it('$25 -> $0.13 (half-up from $0.125)', () => expect(calcPlatformFee(25)).toBe(0.13));
  it('$25.01 -> $0.13', () => expect(calcPlatformFee(25.01)).toBe(0.13));
  it('$100 -> $0.50', () => expect(calcPlatformFee(100)).toBe(0.5));
  it('$1,000 -> $5.00', () => expect(calcPlatformFee(1000)).toBe(5));
  it('$12,345.67 -> $61.73', () => expect(calcPlatformFee(12345.67)).toBe(61.73));
  it('$123.45 -> $0.62 (cent rounding)', () => expect(calcPlatformFee(123.45)).toBe(0.62));
  it('$10 -> $0.05 (no floor)', () => expect(calcPlatformFee(10)).toBe(0.05));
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
