import { describe, it, expect } from 'vitest';
import { calcPlatformFee, PLATFORM_FEE_RATE, MIN_PLATFORM_FEE_USD, PLATFORM_FEE_PERCENT_LABEL } from './constants';

describe('calcPlatformFee (1%, min $0.25)', () => {
  it('uses 1% rate and $0.25 floor', () => {
    expect(PLATFORM_FEE_RATE).toBe(0.01);
    expect(MIN_PLATFORM_FEE_USD).toBe(0.25);
    expect(PLATFORM_FEE_PERCENT_LABEL).toBe('1%');
  });
  it('$10 -> $0.25 minimum', () => expect(calcPlatformFee(10)).toBe(0.25));
  it('$25 -> $0.25 (exactly the floor)', () => expect(calcPlatformFee(25)).toBe(0.25));
  it('$100 -> $1.00', () => expect(calcPlatformFee(100)).toBe(1));
  it('$1,000 -> $10.00', () => expect(calcPlatformFee(1000)).toBe(10));
  it('$123.45 -> $1.23 (rounded to cents)', () => expect(calcPlatformFee(123.45)).toBe(1.23));
  it('$0 / negative / NaN -> no fee', () => {
    expect(calcPlatformFee(0)).toBe(0);
    expect(calcPlatformFee(-5)).toBe(0);
    expect(calcPlatformFee(NaN)).toBe(0);
  });
});
