import { describe, it, expect } from 'vitest';
import { floorCentsIssued } from '../money';
import { PRICE_LIMITS, depthCovers } from '../xrpl-price-core';

describe('floorCentsIssued (tag-path RLUSD)', () => {
  it('decimal, sub-cent and exponent forms round DOWN to the cent', () => {
    expect(floorCentsIssued('25.2531')).toBe(2525);
    expect(floorCentsIssued('2.5253e1')).toBe(2525);
    expect(floorCentsIssued('25.249999')).toBe(2524);
    expect(floorCentsIssued('2525e-2')).toBe(2525);
    expect(floorCentsIssued('1E+2')).toBe(10000);
    expect(floorCentsIssued('9999999999999999e-96')).toBe(0);
    expect(floorCentsIssued('25')).toBe(2500);
  });
  it('junk, negatives and absurd values -> null', () => {
    for (const v of ['-25', 'abc', '', '1e999', '25.2.1', ' ', 25.25, null, '0x10', '1e14']) expect(floorCentsIssued(v)).toBeNull();
  });
});

describe('R1 depth threshold', () => {
  it('TAG_DEPTH_MULTIPLE is 10x; depth must cover 10x the invoice', () => {
    expect(PRICE_LIMITS.TAG_DEPTH_MULTIPLE).toBe(10);
    expect(PRICE_LIMITS.AT_LEDGER_FAIL_CACHE_MS).toBe(300_000);
    expect(depthCovers(252.5, 25.25)).toBe(true);
    expect(depthCovers(252.49, 25.25)).toBe(false);
    expect(depthCovers(NaN, 25.25)).toBe(false);
    expect(depthCovers(Infinity, 25.25)).toBe(false);
  });
});
