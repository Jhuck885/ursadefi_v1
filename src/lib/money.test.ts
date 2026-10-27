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
  it('0.5% fee, half-up, integer math', () => {
    // $25 = 2500¢ → raw 12.5¢ → half-up 13¢
    expect(feeCents(2500)).toBe(13);
    expect(feeCents(2501)).toBe(13); // $25.01
    expect(feeCents(10000)).toBe(50); // $100
    expect(feeCents(100000)).toBe(500); // $1,000
    expect(feeCents(1234567)).toBe(6173); // $12,345.67
    expect(feeCents(3050)).toBe(15); // $30.50
    expect(feeCents(3049)).toBe(15);
    expect(feeCents(12345)).toBe(62);
    expect(feeCents(0)).toBe(0);
    expect(feeCents(1.5)).toBe(0);
  });
  it('lineCents rounds fractional qty to the cent', () => {
    expect(lineCents(1.5, 3333)).toBe(5000); // 4999.5 -> 5000
    expect(lineCents(3, 1010)).toBe(3030);
  });
  it('calcPlatformFee / validateInvoiceAmount use cents', () => {
    expect(calcPlatformFee(30.5)).toBe(0.15);
    expect(validateInvoiceAmount(24.99)).toMatch(/Minimum/);
    expect(validateInvoiceAmount(25)).toBeNull();
    expect(validateInvoiceAmount(25.001)).toMatch(/whole cents/);
  });
});
