import { describe, it, expect } from 'vitest';
import {
  assessXrpQuote,
  fillSlippageBps,
  marketFromLiquidity,
  ammFillSlippageBps,
  XRP_QUOTE_MAX_SLIPPAGE_BPS,
  XRP_QUOTE_MAX_SPREAD_BPS,
  XRP_QUOTE_MIN_DEPTH_MULTIPLE,
  XRP_UNAVAILABLE_MESSAGE,
  type XrpQuoteMarket,
} from '../invoice-xrp-quote';

const inv = 100; // $100 invoice

function okMarket(over: Partial<XrpQuoteMarket> = {}): XrpQuoteMarket {
  return {
    hasAmm: true,
    hasBook: true,
    mid: 1.4,
    spreadBps: 20,
    depthUsd: inv * XRP_QUOTE_MIN_DEPTH_MULTIPLE,
    fillSlippageBps: 10,
    ...over,
  };
}

describe('XRP quote refusal constants', () => {
  it('exposes conservative named defaults in one place', () => {
    expect(XRP_QUOTE_MAX_SPREAD_BPS).toBe(50);
    expect(XRP_QUOTE_MAX_SLIPPAGE_BPS).toBe(75);
    expect(XRP_QUOTE_MIN_DEPTH_MULTIPLE).toBe(5);
    expect(XRP_UNAVAILABLE_MESSAGE).toBe(
      "XRP isn't available for this invoice right now. Pay in RLUSD.",
    );
  });
});

describe('assessXrpQuote refusal cases', () => {
  it('(a) no AMM or order-book liquidity → no_liquidity', () => {
    expect(assessXrpQuote(inv, okMarket({ hasAmm: false }))).toEqual({
      ok: false,
      reason: 'no_liquidity',
    });
    expect(assessXrpQuote(inv, okMarket({ hasBook: false }))).toEqual({
      ok: false,
      reason: 'no_liquidity',
    });
    expect(assessXrpQuote(inv, okMarket({ hasAmm: false, hasBook: false }))).toEqual({
      ok: false,
      reason: 'no_liquidity',
    });
  });

  it('(b) depth at invoice size too small → insufficient_depth', () => {
    const thin = inv * XRP_QUOTE_MIN_DEPTH_MULTIPLE - 0.01;
    expect(assessXrpQuote(inv, okMarket({ depthUsd: thin }))).toEqual({
      ok: false,
      reason: 'insufficient_depth',
    });
    expect(assessXrpQuote(inv, okMarket({ depthUsd: inv * XRP_QUOTE_MIN_DEPTH_MULTIPLE }))).toEqual({
      ok: true,
    });
  });

  it('(c) spread or slippage too wide → spread_too_wide / slippage_too_wide', () => {
    expect(
      assessXrpQuote(inv, okMarket({ spreadBps: XRP_QUOTE_MAX_SPREAD_BPS + 0.01 })),
    ).toEqual({ ok: false, reason: 'spread_too_wide' });
    expect(
      assessXrpQuote(inv, okMarket({ fillSlippageBps: XRP_QUOTE_MAX_SLIPPAGE_BPS + 0.01 })),
    ).toEqual({ ok: false, reason: 'slippage_too_wide' });
    expect(
      assessXrpQuote(inv, okMarket({ fillSlippageBps: Number.POSITIVE_INFINITY })),
    ).toEqual({ ok: false, reason: 'slippage_too_wide' });
  });

  it('fail closed on RPC error or null market', () => {
    expect(assessXrpQuote(inv, null)).toEqual({ ok: false, reason: 'rpc_error' });
    expect(assessXrpQuote(inv, okMarket(), true)).toEqual({ ok: false, reason: 'rpc_error' });
    expect(assessXrpQuote(0, okMarket())).toEqual({ ok: false, reason: 'rpc_error' });
  });
});

describe('fillSlippageBps / marketFromLiquidity', () => {
  it('returns Infinity when the book cannot cover the invoice (exhausts)', () => {
    expect(fillSlippageBps([{ price: 1.4, usd: 50 }], 1.4, 100)).toBe(Number.POSITIVE_INFINITY);
  });

  it('computes VWAP slippage when the book covers', () => {
    // half at mid, half 1% above → ~50 bps slippage
    const asks = [
      { price: 1.4, usd: 50 },
      { price: 1.414, usd: 50 },
    ];
    const bps = fillSlippageBps(asks, 1.4, 100);
    expect(bps).toBeGreaterThan(40);
    expect(bps).toBeLessThan(60);
  });

  it('marketFromLiquidity marks missing book as no liquidity inputs', () => {
    const m = marketFromLiquidity({ xrp: 1e6, rlusd: 1.4e6 }, [], [], 100);
    expect(m.hasBook).toBe(false);
    expect(assessXrpQuote(100, m).ok).toBe(false);
  });

  it('ammFillSlippageBps is ~invoice/pool bps for small fills (not a flat 100 bps)', () => {
    // Pool shaped like measured mainnet (~1.82M XRP / ~$2.40M RLUSD)
    const amm = { xrp: 1_820_000, rlusd: 2_400_000 };
    const slip25 = ammFillSlippageBps(amm, 25);
    const slip100 = ammFillSlippageBps(amm, 100);
    const slip1000 = ammFillSlippageBps(amm, 1_000);
    const slip10000 = ammFillSlippageBps(amm, 10_000);
    expect(slip25).toBeGreaterThan(0);
    expect(slip25).toBeLessThan(1); // ~0.1 bps
    expect(slip100).toBeGreaterThan(0.2);
    expect(slip100).toBeLessThan(1); // ~0.4 bps
    expect(slip1000).toBeGreaterThan(3);
    expect(slip1000).toBeLessThan(6); // ~4.2 bps
    expect(slip10000).toBeGreaterThan(30);
    expect(slip10000).toBeLessThan(55); // ~42 bps
    expect(ammFillSlippageBps(amm, 0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('marketFromLiquidity uses AMM CP slip (regression: not synthetic +100 bps)', () => {
    // Mainnet-shaped pool + ~11 bps spread book with enough near-mid depth for 5×$10k
    const amm = { xrp: 1_820_000, rlusd: 2_400_000 };
    const mid = amm.rlusd / amm.xrp; // ~1.3187
    const halfSpread = mid * (11.2 / 2 / 10_000); // ~11 bps total
    const asks = [{ price: mid + halfSpread, usd: 100_000 }];
    const bids = [{ price: mid - halfSpread, usd: 100_000 }];
    for (const size of [25, 100, 1_000, 10_000] as const) {
      const m = marketFromLiquidity(amm, asks, bids, size, 0.02);
      expect(m.hasAmm).toBe(true);
      expect(m.hasBook).toBe(true);
      expect(m.spreadBps).toBeLessThan(XRP_QUOTE_MAX_SPREAD_BPS);
      expect(m.depthUsd).toBeGreaterThanOrEqual(size * XRP_QUOTE_MIN_DEPTH_MULTIPLE);
      // Old bug reported ~100 bps for every size ≤ ammUp; must be real CP impact instead
      expect(m.fillSlippageBps).toBeLessThan(XRP_QUOTE_MAX_SLIPPAGE_BPS);
      expect(m.fillSlippageBps).toBeLessThan(60); // $10k ~42 bps; never the flat 100
      expect(assessXrpQuote(size, m)).toEqual({ ok: true });
    }
  });

  it('marketFromLiquidity still walks the book when there is no AMM', () => {
    // Symmetric book so mid equals the first ask price used in the direct fillSlippageBps case
    const asks = [
      { price: 1.4, usd: 50 },
      { price: 1.414, usd: 50 },
    ];
    const bids = [{ price: 1.4, usd: 100 }]; // mid = 1.4
    const m = marketFromLiquidity(null, asks, bids, 100, 0.02);
    expect(m.hasAmm).toBe(false);
    expect(m.mid).toBe(1.4);
    expect(m.fillSlippageBps).toBe(fillSlippageBps(asks, 1.4, 100));
    expect(m.fillSlippageBps).toBeGreaterThan(40);
    expect(m.fillSlippageBps).toBeLessThan(60);
  });

  it('refuses when AMM CP slippage exceeds the cap (size above the limit)', () => {
    const amm = { xrp: 1_820_000, rlusd: 2_400_000 };
    const mid = amm.rlusd / amm.xrp;
    const halfSpread = mid * (11.2 / 2 / 10_000);
    const asks = [{ price: mid + halfSpread, usd: 200_000 }];
    const bids = [{ price: mid - halfSpread, usd: 200_000 }];
    // ~$25k → ~104 bps CP slip > 75
    const huge = 25_000;
    const m = marketFromLiquidity(amm, asks, bids, huge, 0.02);
    expect(m.fillSlippageBps).toBeGreaterThan(XRP_QUOTE_MAX_SLIPPAGE_BPS);
    expect(assessXrpQuote(huge, m)).toEqual({ ok: false, reason: 'slippage_too_wide' });
  });
});
