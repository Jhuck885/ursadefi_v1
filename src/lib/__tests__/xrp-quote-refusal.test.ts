import { describe, it, expect } from 'vitest';
import {
  assessXrpQuote,
  fillSlippageBps,
  marketFromLiquidity,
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
});
