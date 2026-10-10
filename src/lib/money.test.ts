import { describe, it, expect } from 'vitest';
import { toCents, feeCents, lineCents } from './money';
import { calcPlatformFee, validateInvoiceAmount } from './constants';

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
  it('1% fee, half-up, integer math', () => {
    expect(feeCents(2500)).toBe(25);
    expect(feeCents(3050)).toBe(31); // 30.5 cents -> 31
    expect(feeCents(3049)).toBe(30);
    expect(feeCents(12345)).toBe(123);
    expect(feeCents(0)).toBe(0);
    expect(feeCents(1.5)).toBe(0);
  });
  it('lineCents rounds fractional qty to the cent', () => {
    expect(lineCents(1.5, 3333)).toBe(5000); // 4999.5 -> 5000
    expect(lineCents(3, 1010)).toBe(3030);
  });
  it('calcPlatformFee / validateInvoiceAmount use cents', () => {
    expect(calcPlatformFee(30.5)).toBe(0.31);
    expect(validateInvoiceAmount(24.99)).toMatch(/Minimum/);
    expect(validateInvoiceAmount(25)).toBeNull();
    expect(validateInvoiceAmount(25.001)).toMatch(/whole cents/);
  });
});
