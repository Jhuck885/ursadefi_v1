import { describe, it, expect } from 'vitest';
import { toCents, feeCents, lineCents, PLATFORM_FEE_BPS } from './money';
import { calcPlatformFee, validateInvoiceAmount, PLATFORM_FEE_RATE } from './constants';

describe('integer cents', () => {
  it('toCents parses numbers and decimal strings exactly', () => {
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(101)).toBe(10100);
    expect(toCents('40.40')).toBe(4040);
    expect(toCents('40.4')).toBe(4040);
    expect(toCents('50.500')).toBe(5050);
    expect(toCents(1.005)).toBeNull(); // sub-cent
    expect(toCents('1.005')).toBeNull();
    for (const bad of [-1, NaN, Infinity, '1e3', '', ' ', 'abc', '-5', null, undefined, {}]) expect(toCents(bad)).toBeNull();
  });
  it('feeCents: half-up integer math from PLATFORM_FEE_BPS (no hardcoded %)', () => {
    expect(PLATFORM_FEE_BPS).toBe(Math.round(PLATFORM_FEE_RATE * 10_000));
    const halfUp = (cents: number) => Math.floor((cents * PLATFORM_FEE_BPS + 5000) / 10000);
    expect(feeCents(2500)).toBe(halfUp(2500));
    expect(feeCents(3050)).toBe(halfUp(3050));
    expect(feeCents(3049)).toBe(halfUp(3049));
    expect(feeCents(12345)).toBe(halfUp(12345));
    expect(feeCents(0)).toBe(0);
    expect(feeCents(1.5)).toBe(0);
    // property: no fee floor — tiny positive subtotals still get a non-negative fee
    expect(feeCents(1)).toBeGreaterThanOrEqual(0);
  });
  it('lineCents rounds fractional qty to the cent', () => {
    expect(lineCents(1.5, 3333)).toBe(5000); // 4999.5 -> 5000
    expect(lineCents(3, 1010)).toBe(3030);
  });
  it('calcPlatformFee / validateInvoiceAmount use cents', () => {
    expect(calcPlatformFee(30.5)).toBe(feeCents(3050) / 100);
    expect(validateInvoiceAmount(24.99)).toMatch(/Minimum/);
    expect(validateInvoiceAmount(25)).toBeNull();
    expect(validateInvoiceAmount(25.001)).toMatch(/whole cents/);
  });
});
