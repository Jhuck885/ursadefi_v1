import { describe, it, expect } from 'vitest';
import {
  calcPlatformFee,
  validateInvoiceAmount,
  PLATFORM_FEE_RATE,
  PLATFORM_FEE_PERCENT_LABEL,
  MIN_INVOICE_AMOUNT_USD,
} from './constants';
import * as constants from './constants';

describe('calcPlatformFee (1%, no minimum fee)', () => {
  it('uses 1% and has no fee floor', () => {
    expect(PLATFORM_FEE_RATE).toBe(0.01);
    expect(PLATFORM_FEE_PERCENT_LABEL).toBe('1%');
    expect((constants as Record<string, unknown>).MIN_PLATFORM_FEE_USD).toBeUndefined();
  });
  it('$25 -> $0.25', () => expect(calcPlatformFee(25)).toBe(0.25));
  it('$100 -> $1.00', () => expect(calcPlatformFee(100)).toBe(1));
  it('$1,000 -> $10.00', () => expect(calcPlatformFee(1000)).toBe(10));
  it('$123.45 -> $1.23 (cent rounding)', () => expect(calcPlatformFee(123.45)).toBe(1.23));
  it('$10 -> $0.10 (no floor)', () => expect(calcPlatformFee(10)).toBe(0.1));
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
