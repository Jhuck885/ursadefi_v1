import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SentimentDashboard from '@/components/sentiment/SentimentDashboard';
import {
  annualiseExcessFundingPct,
  combineSocialIntentPillar,
  computeComposite,
  computeKalshiCrossCheck,
  downsampleTicks,
  driftlessNeutral,
  floorTo15MinUtc,
  formatCentralTime,
  interpolateBasis90d,
  normalizePolymarketLadder,
  parseFarsideHtml,
  parseKalshiStrike,
  parsePolymarketStrikeAndDir,
  parseSerpApiGoogleTrends,
  parseSerpApiGoogleTrends7dPair,
  scoreBasisComponent,
  scoreEtfFlows,
  scoreGoogleTrends,
  scorePolymarketFromTouchProbs,
  scorePolymarketPillar,
  scoreXIntent,
  selectPolymarketEvent,
  sentimentRangeSinceIso,
  type KalshiRawMarket,
  type PolymarketRawEvent,
  type PolymarketRawMarket,
} from '@/lib/sentiment/scoring';
import {
  FIXED_WEIGHTS,
  type PillarKey,
  type PillarReading,
  type SentimentApiResponse,
  type SentimentTickRow,
} from '@/lib/sentiment/types';
import { GOOGLE_TRENDS_KEYWORDS_V1, X_QUERIES_V1 } from '@/lib/sentiment/x-queries.v1';

function makePillar(score: number | null, status: 'live' | 'stale' | 'dropped' = 'live'): PillarReading {
  return {
    score,
    status,
    source_url: 'https://example.com',
    source_time_utc: '2026-12-17T20:45:00Z',
    fetched_utc: '2026-12-17T20:58:00Z',
    n_or_liquidity: 100,
    note: 'test',
  };
}

describe('btc sentiment scoring engine (v3)', () => {
  it('composite regression: rev1 46.0/10.6/42.1/43.1 -> 35.6', () => {
    const out = computeComposite(
      {
        x: makePillar(46.0),
        etf: makePillar(10.6),
        deriv: makePillar(42.1),
        pm: makePillar(43.1),
      },
      FIXED_WEIGHTS,
    );
    expect(out.composite_status).toBe('live');
    expect(out.live_pillars).toBe(4);
    expect(Math.round(out.composite! * 10) / 10).toBe(35.6);
  });

  it('rev3 reference composite: 46.0/10.6/41.0/46.4 -> 35.98 (36.0 displayed)', () => {
    const out = computeComposite(
      {
        x: makePillar(46.0),
        etf: makePillar(10.6),
        deriv: makePillar(41.0),
        pm: makePillar(46.4),
      },
      FIXED_WEIGHTS,
    );
    expect(out.composite_status).toBe('live');
    expect(out.live_pillars).toBe(4);
    expect(out.composite).toBe(35.98);
    expect(Math.round(out.composite! * 10) / 10).toBe(36.0);
    expect(out.weights_used).toEqual({ x: 30, etf: 25, deriv: 25, pm: 20 });
  });

  it('enforces degraded (3 live) and unavailable (<3 live) safeguards without dividing by zero', () => {
    // 3 live + 1 stale (stale must NOT count as live)
    const degraded = computeComposite({
      x: makePillar(46.0, 'live'),
      etf: makePillar(10.6, 'stale'),
      deriv: makePillar(41.0, 'live'),
      pm: makePillar(46.4, 'live'),
    });
    expect(degraded.composite_status).toBe('degraded');
    expect(degraded.live_pillars).toBe(3);
    expect(degraded.weights_used.etf).toBeUndefined();
    expect(degraded.dropped_reasons.etf).toContain('stale');
    expect(degraded.composite).not.toBeNull();

    // 2 live -> unavailable, composite null
    const twoLive = computeComposite({
      x: makePillar(46.0, 'live'),
      etf: makePillar(10.6, 'stale'),
      deriv: makePillar(41.0, 'dropped'),
      pm: makePillar(46.4, 'live'),
    });
    expect(twoLive.composite_status).toBe('unavailable');
    expect(twoLive.live_pillars).toBe(2);
    expect(twoLive.composite).toBeNull();

    // 0 live -> no crash, composite null
    const zeroLive = computeComposite({
      x: makePillar(null, 'dropped'),
      etf: makePillar(null, 'dropped'),
      deriv: makePillar(null, 'dropped'),
      pm: makePillar(null, 'dropped'),
    });
    expect(zeroLive.composite_status).toBe('unavailable');
    expect(zeroLive.live_pillars).toBe(0);
    expect(zeroLive.composite).toBeNull();
  });

  it('X rolling 24h window spans 00:00 UTC without resetting, gates N < 200, and checks 2h freshness', () => {
    const nowUtc = new Date('2026-12-17T02:30:00Z'); // 2.5h past UTC midnight
    const buckets = [
      // Prior UTC day buckets inside trailing 24h
      { hour_utc: '2026-12-16T22:00:00Z', greed_count: 100, fear_count: 100 },
      { hour_utc: '2026-12-16T23:00:00Z', greed_count: 50, fear_count: 50 },
      // After 00:00 UTC reset boundary
      { hour_utc: '2026-12-17T00:00:00Z', greed_count: 30, fear_count: 20 },
      { hour_utc: '2026-12-17T01:00:00Z', greed_count: 20, fear_count: 30 },
    ];
    const reading = scoreXIntent(buckets, nowUtc);
    expect(reading.status).toBe('live'); // newest 01:00Z is 1.5h old <= 2h
    expect(reading.n_or_liquidity).toBe(400); // includes 12-16 buckets across 00:00 UTC
    expect(reading.score).toBe(50);

    // Low sample (< 200) drops visibly
    const low = scoreXIntent(
      [{ hour_utc: '2026-12-17T02:00:00Z', greed_count: 80, fear_count: 80 }],
      nowUtc,
    );
    expect(low.status).toBe('dropped');
    expect(low.score).toBeNull();
    expect(low.note).toContain('low sample');
  });

  it('Polymarket driftless neutral correction and rev3 Pillar 4 arithmetic (M5, K1)', () => {
    expect(Math.round(driftlessNeutral(0.10) * 10000) / 100).toBe(47.5);
    expect(Math.round(driftlessNeutral(0.20) * 10000) / 100).toBe(45.02);

    const rev3 = scorePolymarketFromTouchProbs({
      k10: { pu: 0.4146, pd: 0.4774 },
      k20: { pu: 0.1234, pd: 0.1942 },
    });
    expect(rev3.k10.share).toBe(46.48);
    expect(rev3.k10.neutral).toBe(47.5);
    expect(rev3.k10.score).toBe(48.98);
    expect(rev3.k20.share).toBe(38.85);
    expect(rev3.k20.neutral).toBe(45.02);
    // Note: 38.8539 - 45.0166 + 50 = 43.84; mean of 48.98 and 43.84 is 46.41 -> 46.4
    expect(rev3.k20.score).toBe(43.84);
    expect(rev3.score).toBe(46.4);

    // Clamps to [0, 100]
    const extremeHigh = scorePolymarketFromTouchProbs({
      k10: { pu: 0.99, pd: 0.01 },
      k20: { pu: 0.99, pd: 0.01 },
    });
    expect(extremeHigh.score).toBeLessThanOrEqual(100);
    const extremeLow = scorePolymarketFromTouchProbs({
      k10: { pu: 0.01, pd: 0.99 },
      k20: { pu: 0.01, pd: 0.99 },
    });
    expect(extremeLow.score).toBeGreaterThanOrEqual(0);
  });

  it('Polymarket parses slug strikes (ignoring sort-index groupItemThreshold), deduplicates deterministically, anchors to Binance, and handles 72h rollover (M3, M4, M5)', () => {
    const sample = parsePolymarketStrikeAndDir({
      slug: 'will-bitcoin-dip-to-40k-in-december-2026',
      question: 'Will Bitcoin dip to $40,000 in December?',
      groupItemThreshold: '18',
    });
    expect(sample).toEqual({ dir: 'down', strike: 40000 });

    const deduped = normalizePolymarketLadder([
      // Wider spread duplicate at 40k down -> should lose
      {
        slug: 'will-bitcoin-dip-to-40k-in-december-2026',
        conditionId: '0xwide',
        acceptingOrders: true,
        bestBid: 0.28,
        bestAsk: 0.35,
        liquidity: 999999,
      },
      // Tighter spread at 40k down -> should win
      {
        slug: 'will-bitcoin-dip-to-40k-in-december-2026',
        conditionId: '0xtight',
        acceptingOrders: true,
        bestBid: 0.317,
        bestAsk: 0.321,
        liquidity: 90716,
      },
      // Spread > 30% -> rejected
      {
        slug: 'will-bitcoin-reach-60k-in-december-2026',
        conditionId: '0xwide30',
        acceptingOrders: true,
        bestBid: 0.05,
        bestAsk: 0.15,
        liquidity: 50000,
      },
    ]);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].conditionId).toBe('0xtight');

    // 72h rollover test: current event ends in 24h -> must switch to Jan event
    const binanceSpot = 46095.36;
    const decMarkets = [
      { slug: 'will-bitcoin-reach-50k-in-dec', acceptingOrders: true, bestBid: 0.44, bestAsk: 0.45, liquidity: 50000 },
      { slug: 'will-bitcoin-reach-60k-in-dec', acceptingOrders: true, bestBid: 0.09, bestAsk: 0.10, liquidity: 50000 },
      { slug: 'will-bitcoin-dip-to-45k-in-dec', acceptingOrders: true, bestBid: 0.65, bestAsk: 0.66, liquidity: 50000 },
      { slug: 'will-bitcoin-dip-to-35k-in-dec', acceptingOrders: true, bestBid: 0.12, bestAsk: 0.13, liquidity: 50000 },
    ];
    const janMarkets = [
      { slug: 'will-bitcoin-reach-48k-in-jan', acceptingOrders: true, bestBid: 0.54, bestAsk: 0.55, liquidity: 80000 },
      { slug: 'will-bitcoin-reach-58k-in-jan', acceptingOrders: true, bestBid: 0.14, bestAsk: 0.15, liquidity: 80000 },
      { slug: 'will-bitcoin-dip-to-44k-in-jan', acceptingOrders: true, bestBid: 0.59, bestAsk: 0.60, liquidity: 80000 },
      { slug: 'will-bitcoin-dip-to-34k-in-jan', acceptingOrders: true, bestBid: 0.15, bestAsk: 0.16, liquidity: 80000 },
    ];
    const events: PolymarketRawEvent[] = [
      {
        slug: 'what-price-will-bitcoin-hit-in-december-2026',
        title: 'What price will Bitcoin hit in December?',
        endDate: '2026-12-31T05:00:00Z',
        markets: decMarkets,
      },
      {
        slug: 'what-price-will-bitcoin-hit-in-january-2027',
        title: 'What price will Bitcoin hit in January?',
        endDate: '2027-02-01T05:00:00Z',
        markets: janMarkets,
      },
    ];
    const res = scorePolymarketPillar({
      events,
      binanceSpot,
      nowUtc: new Date('2026-12-30T10:00:00Z'), // within 72h of Dec 31
      fetchedAtUtc: '2026-12-30T10:00:00Z',
    });
    expect(res.selectedEvent?.slug).toBe('what-price-will-bitcoin-hit-in-january-2027');
    expect(res.pillar.status).toBe('live');
    expect((res.pillar.extra as { spot_binance: number }).spot_binance).toBe(binanceSpot);

    // Live Gamma regression: pt-encoded half strikes (47pt5k, 42pt5k) and annual "hit in 2026" exclusion
    expect(
      parsePolymarketStrikeAndDir({
        slug: 'will-bitcoin-reach-47pt5k-in-december-2026-from-december-14',
        groupItemTitle: '↑ 47,500',
        question: 'Will Bitcoin reach $47,500 in December?',
      }),
    ).toEqual({ dir: 'up', strike: 47500 });
    expect(
      parsePolymarketStrikeAndDir({
        slug: 'will-bitcoin-dip-to-42pt5k-in-december-2026-from-december-5',
        groupItemTitle: '↓ 42,500',
        question: 'Will Bitcoin dip to $42,500 in December?',
      }),
    ).toEqual({ dir: 'down', strike: 42500 });
    expect(
      parsePolymarketStrikeAndDir({
        slug: 'custom-slug-without-strike',
        groupItemTitle: '↑ 52,500',
      }),
    ).toEqual({ dir: 'up', strike: 52500 });

    const annualAndDec = selectPolymarketEvent(
      [
        {
          slug: 'what-price-will-bitcoin-hit-before-2027',
          title: 'What price will Bitcoin hit in 2026?',
          endDate: '2027-01-01T05:00:00Z',
          markets: [{ slug: 'will-bitcoin-reach-95000-by-december-31-2026', acceptingOrders: true, bestBid: 0.002, bestAsk: 0.003 }],
        },
        {
          slug: 'what-price-will-bitcoin-hit-in-december-2026',
          title: 'What price will Bitcoin hit in December?',
          endDate: '2027-01-01T05:00:00Z',
          markets: [
            { slug: 'will-bitcoin-reach-50k-in-december-2026-from-december-10', acceptingOrders: true, bestBid: 0.43, bestAsk: 0.44 },
            { slug: 'will-bitcoin-reach-52pt5k-in-december-2026', acceptingOrders: true, bestBid: 0.22, bestAsk: 0.23 },
            { slug: 'will-bitcoin-reach-55k-in-december-2026', acceptingOrders: true, bestBid: 0.11, bestAsk: 0.12 },
            { slug: 'will-bitcoin-reach-57pt5k-in-december-2026', acceptingOrders: true, bestBid: 0.06, bestAsk: 0.07 },
            { slug: 'will-bitcoin-dip-to-42pt5k-in-december-2026-from-december-5', acceptingOrders: true, bestBid: 0.545, bestAsk: 0.554 },
            { slug: 'will-bitcoin-dip-to-40k-in-december-2026', acceptingOrders: true, bestBid: 0.299, bestAsk: 0.309 },
            { slug: 'will-bitcoin-dip-to-37pt5k-in-december-2026', acceptingOrders: true, bestBid: 0.173, bestAsk: 0.181 },
            { slug: 'will-bitcoin-dip-to-35k-in-december-2026', acceptingOrders: true, bestBid: 0.09, bestAsk: 0.10 },
          ],
        },
      ],
      45699.22,
      new Date('2026-12-18T16:28:00Z'),
    );
    expect('event' in annualAndDec).toBe(true);
    if ('event' in annualAndDec) {
      expect(annualAndDec.event.slug).toBe('what-price-will-bitcoin-hit-in-december-2026');
      expect(annualAndDec.ladder.some((s) => s.strike === 42500 && s.dir === 'down')).toBe(true);
      expect(annualAndDec.ladder.some((s) => s.strike === 52500 && s.dir === 'up')).toBe(true);
    }
  });

  it('Derivatives basis (2.37% vs 4.18% SOFR -> 41.0), constant-90d interpolation, and ETF parser (S2, S3)', () => {
    expect(Math.round(scoreBasisComponent(2.37, 4.18) * 10) / 10).toBe(41.0);
    // 0.01% per 8h settled funding == 0.00%/yr excess over OKX baseline
    expect(Math.round(annualiseExcessFundingPct(0.0001, 8 * 3600_000) * 100) / 100).toBe(0);

    const basis90 = interpolateBasis90d([
      { instrument: 'BTC-WEEKLY', daysToExpiry: 7, annualisedBasisPct: 9.0 }, // <20d ignored when bracket exists
      { instrument: 'BTC-60D', daysToExpiry: 60, annualisedBasisPct: 2.0 },
      { instrument: 'BTC-120D', daysToExpiry: 120, annualisedBasisPct: 4.0 },
    ]);
    expect(basis90).toBe(3.0);

    const html = `
      <table>
        <tr><td>Date</td><td>IBIT</td><td>FBTC</td><td>Total</td></tr>
        <tr><td>15 Dec 2026</td><td>(100.0)</td><td>(150.8)</td><td>(250.8)</td></tr>
        <tr><td>16 Dec 2026</td><td>(200.0)</td><td>(81.6)</td><td>(281.6)</td></tr>
        <tr><td>17 Dec 2026</td><td>-</td><td>12.0</td><td>-</td></tr>
      </table>`;
    const parsed = parseFarsideHtml(html);
    expect(parsed).toEqual([
      { day_utc: '2026-12-15', total_m: -250.8 },
      { day_utc: '2026-12-16', total_m: -281.6 },
    ]);

    const etf = scoreEtfFlows(
      [
        { day_utc: '2026-12-10', total_m: -40.8 },
        { day_utc: '2026-12-11', total_m: -197.2 },
        { day_utc: '2026-12-14', total_m: -293.2 },
        { day_utc: '2026-12-15', total_m: -250.8 },
        { day_utc: '2026-12-16', total_m: -281.6 },
      ],
      [],
      new Date('2026-12-17T20:58:00Z'),
    );
    expect(Math.round(etf.score! * 10) / 10).toBe(10.6);
    expect(etf.note).toContain('provisional scale');
    expect(etf.note).toContain('non-primary');
  });

  it('Kalshi read-only cross-check: alignment thresholds, live *_fp parsing, fallback exclusion of race contracts, and 0% weight invariance', () => {
    const now = new Date('2026-12-17T20:58:00Z');
    const fetched = '2026-12-17T20:58:00Z';

    const kalshiLive: KalshiRawMarket[] = [
      {
        ticker: 'KXBTCMINY-27JAN01-40000.00',
        strike_type: 'less',
        floor_strike: null,
        yes_bid: null,
        yes_ask: null,
        yes_bid_dollars: '0.3000',
        yes_ask_dollars: '0.3100',
        open_interest: null,
        open_interest_fp: '573129.47',
        close_time: '2027-01-01T05:00:00Z',
        expiration_time: null,
      },
    ];
    const pmMarkets = [
      {
        slug: 'will-bitcoin-dip-to-40k-in-december-2026',
        question: 'Will Bitcoin dip to $40,000 in December?',
        bestBid: 0.317,
        bestAsk: 0.321,
        acceptingOrders: true,
      },
    ];

    const aligned = computeKalshiCrossCheck({
      kalshiMarkets: kalshiLive,
      pmMarkets,
      coinbaseSpot: 46046.75,
      coinbaseFetchedUtc: fetched,
      kalshiFetchedUtc: fetched,
      pmFetchedUtc: fetched,
      nowUtc: now,
    });
    expect(aligned.kalshi_mid).toBe(0.305);
    expect(aligned.pm_mid).toBe(0.319);
    expect(aligned.divergence_pp).toBe(-1.4);
    expect(aligned.status).toBe('aligned');
    expect(aligned.coinbase_spot).toBe(46046.75);

    // Thresholds +5.0 -> aligned; +5.1 -> divergent; -5.1 -> divergent
    const divPos50 = computeKalshiCrossCheck({
      kalshiMarkets: [{ ...kalshiLive[0], yes_bid_dollars: '0.3690', yes_ask_dollars: '0.3690' }],
      pmMarkets,
      coinbaseSpot: 46046.75,
      coinbaseFetchedUtc: fetched,
      kalshiFetchedUtc: fetched,
      pmFetchedUtc: fetched,
      nowUtc: now,
    });
    expect(divPos50.divergence_pp).toBe(5.0);
    expect(divPos50.status).toBe('aligned');

    const divPos51 = computeKalshiCrossCheck({
      kalshiMarkets: [{ ...kalshiLive[0], yes_bid_dollars: '0.3700', yes_ask_dollars: '0.3700' }],
      pmMarkets,
      coinbaseSpot: 46046.75,
      coinbaseFetchedUtc: fetched,
      kalshiFetchedUtc: fetched,
      pmFetchedUtc: fetched,
      nowUtc: now,
    });
    expect(divPos51.divergence_pp).toBe(5.1);
    expect(divPos51.status).toBe('divergent');

    const divNeg51 = computeKalshiCrossCheck({
      kalshiMarkets: [{ ...kalshiLive[0], yes_bid_dollars: '0.2680', yes_ask_dollars: '0.2680' }],
      pmMarkets,
      coinbaseSpot: 46046.75,
      coinbaseFetchedUtc: fetched,
      kalshiFetchedUtc: fetched,
      pmFetchedUtc: fetched,
      nowUtc: now,
    });
    expect(divNeg51.divergence_pp).toBe(-5.1);
    expect(divNeg51.status).toBe('divergent');

    // Wide spread (> 5c), 0 OI, or stale -> unavailable & divergence_pp null
    const badSpread = computeKalshiCrossCheck({
      kalshiMarkets: [{ ...kalshiLive[0], yes_bid_dollars: '0.2500', yes_ask_dollars: '0.3500' }],
      pmMarkets,
      coinbaseSpot: 46046.75,
      coinbaseFetchedUtc: fetched,
      kalshiFetchedUtc: fetched,
      pmFetchedUtc: fetched,
      nowUtc: now,
    });
    expect(badSpread.status).toBe('unavailable');
    expect(badSpread.divergence_pp).toBeNull();

    // The only qualifying below-spot contract is selected. Race contracts (KXBTC*VS*) never qualify.
    const fallback = computeKalshiCrossCheck({
      kalshiMarkets: [
        {
          ticker: 'KXBTC40VS50-26DEC31',
          strike_type: 'less',
          yes_bid_dollars: '0.40',
          yes_ask_dollars: '0.42',
          open_interest_fp: '999999',
          close_time: '2027-01-01T05:00:00Z',
        },
        {
          ticker: 'KXBTCMINMON-BTC-26DEC31-4000000',
          strike_type: 'less',
          yes_bid_dollars: '0.31',
          yes_ask_dollars: '0.32',
          open_interest_fp: '122417.83',
          close_time: '2027-01-01T04:59:59Z',
        },
      ],
      pmMarkets,
      coinbaseSpot: 46046.75,
      coinbaseFetchedUtc: fetched,
      kalshiFetchedUtc: fetched,
      pmFetchedUtc: fetched,
      nowUtc: now,
    });
    expect(fallback.ticker).toBe('KXBTCMINMON-BTC-26DEC31-4000000');
    expect(fallback.status).toBe('aligned');

    // Invariance: composite never depends on Kalshi cross-check state
    const pillars: Record<PillarKey, PillarReading> = {
      x: makePillar(46.0),
      etf: makePillar(10.6),
      deriv: makePillar(41.0),
      pm: makePillar(46.4),
    };
    expect(computeComposite(pillars).composite).toBe(35.98);
  });

  it('time helpers floor to 15-min UTC, downsample 7d to hourly UTC, and display CT labels (M8, S7)', () => {
    expect(floorTo15MinUtc(new Date('2026-12-17T20:58:12Z')).toISOString()).toBe('2026-12-17T20:45:00.000Z');
    expect(formatCentralTime('2026-12-17T20:58:00Z')).toContain('CT');

    const baseTick = {
      computed_utc: '2026-12-17T20:58:00Z',
      method_version: 'v3.0',
      composite: 36.0,
      composite_status: 'live' as const,
      live_pillars: 4,
      weights_used: FIXED_WEIGHTS,
      dropped_reasons: {},
      x_pillar: makePillar(46),
      etf_pillar: makePillar(10.6),
      deriv_pillar: makePillar(41),
      pm_pillar: makePillar(46.4),
      kalshi_xcheck: null,
      kalshi_xcheck_ticker: null,
      kalshi_xcheck_strike: null,
      kalshi_xcheck_mid: null,
      pm_xcheck_mid: null,
      divergence_pp: null,
      xcheck_status: null,
      xcheck_coinbase_spot: null,
      btc_coinbase: 46052,
      btc_binance: 46095,
      altme_fng: 8,
      altme_fng_day: '2026-12-17',
    };
    const sampled7d = downsampleTicks(
      [
        { ...baseTick, tick_utc: '2026-12-17T20:15:00Z', composite: 35.1 },
        { ...baseTick, tick_utc: '2026-12-17T20:45:00Z', composite: 36.0 },
      ],
      '7d',
    );
    expect(sampled7d).toHaveLength(1);
    expect(sampled7d[0].composite).toBe(36.0);
  });

  it('client UI, X queries (no @grok), Google Trends keywords, and 50/50 Pillar 1 blend adhere to guardrails', () => {
    const joinedQueries = X_QUERIES_V1.map((q) => q.query).join('\n');
    expect(X_QUERIES_V1).toHaveLength(2);
    expect(joinedQueries).not.toMatch(/@grok/i);
    expect(joinedQueries).not.toMatch(/how to buy|btc 100k|btc 80k|bitcoin 100k/i);

    const joinedTrends = GOOGLE_TRENDS_KEYWORDS_V1.map((k) => k.term).join('\n');
    expect(GOOGLE_TRENDS_KEYWORDS_V1).toHaveLength(4);
    expect(joinedTrends).not.toMatch(/how to buy|btc 100k|btc 80k|bitcoin 100k/i);

    const nowUtc = new Date('2026-12-18T17:00:00Z');
    const snap = parseSerpApiGoogleTrends(
      {
        interest_over_time: {
          timeline_data: [
            {
              timestamp: String(Math.floor(Date.parse('2026-12-18T15:00:00Z') / 1000)),
              values: [
                { query: 'buy bitcoin', extracted_value: 60 },
                { query: 'bitcoin bull', extracted_value: 30 },
                { query: 'sell bitcoin', extracted_value: 40 },
                { query: 'bitcoin crash', extracted_value: 50 },
              ],
            },
            {
              timestamp: String(Math.floor(Date.parse('2026-12-18T16:00:00Z') / 1000)),
              values: [
                { query: 'buy bitcoin', extracted_value: 50 },
                { query: 'bitcoin bull', extracted_value: 40 },
                { query: 'sell bitcoin', extracted_value: 30 },
                { query: 'bitcoin crash', extracted_value: 60 },
              ],
            },
          ],
        },
      },
      GOOGLE_TRENDS_KEYWORDS_V1,
      nowUtc,
    );
    expect(snap).not.toBeNull();
    expect(snap!.greed_sum).toBe(180);
    expect(snap!.fear_sum).toBe(180);
    expect(snap!.score).toBe(50);

    const freshTrends = scoreGoogleTrends(snap, nowUtc);
    expect(freshTrends.status).toBe('live');

    const staleTrends = scoreGoogleTrends(
      { ...snap!, fetched_utc: '2026-12-18T03:00:00Z' },
      nowUtc,
    );
    expect(staleTrends.status).toBe('stale');

    const liveX = makePillar(40.0, 'live');
    const droppedX = makePillar(null, 'dropped');
    const droppedTrends = makePillar(null, 'dropped');

    // 50/50 blend when both live
    const blended = combineSocialIntentPillar(liveX, freshTrends, nowUtc);
    expect(blended.status).toBe('live');
    expect(blended.score).toBe(45);

    // Explicit fallback when only Google Trends is live
    const trendsOnly = combineSocialIntentPillar(droppedX, freshTrends, nowUtc);
    expect(trendsOnly.status).toBe('live');
    expect(trendsOnly.score).toBe(50);
    expect(trendsOnly.note).toContain('X posts unavailable');

    // Explicit fallback when only X is live
    const xOnly = combineSocialIntentPillar(liveX, droppedTrends, nowUtc);
    expect(xOnly.status).toBe('live');
    expect(xOnly.score).toBe(40);
    expect(xOnly.note).toContain('Google Trends unavailable');

    // 7d self-normalised Google Trends cancels out baseline volume asymmetry ("buy bitcoin" >> "sell bitcoin")
    const make7dSeries = (recentBuy: number, baseBuy: number, recentSell: number, baseSell: number) => {
      const bullPts = [];
      const bearPts = [];
      const nowMs = nowUtc.getTime();
      for (let h = 167; h >= 1; h -= 1) {
        const ts = String(Math.floor((nowMs - h * 3600_000) / 1000));
        const isRecent = h <= 24;
        bullPts.push({
          timestamp: ts,
          values: [
            { query: 'buy bitcoin', extracted_value: isRecent ? recentBuy : baseBuy },
            { query: 'bitcoin bull', extracted_value: 0 },
          ],
        });
        bearPts.push({
          timestamp: ts,
          values: [
            { query: 'sell bitcoin', extracted_value: isRecent ? recentSell : baseSell },
            { query: 'bitcoin crash', extracted_value: isRecent ? recentSell : baseSell },
          ],
        });
      }
      return {
        bull: { interest_over_time: { timeline_data: bullPts } },
        bear: { interest_over_time: { timeline_data: bearPts } },
      };
    };

    const steady7d = make7dSeries(80, 80, 20, 20);
    const neutral7d = parseSerpApiGoogleTrends7dPair(
      steady7d.bull,
      steady7d.bear,
      GOOGLE_TRENDS_KEYWORDS_V1,
      nowUtc,
    );
    expect(neutral7d).not.toBeNull();
    expect(neutral7d!.score).toBe(50);

    const fearSurge7d = make7dSeries(60, 80, 40, 20);
    const fear7d = parseSerpApiGoogleTrends7dPair(
      fearSurge7d.bull,
      fearSurge7d.bear,
      GOOGLE_TRENDS_KEYWORDS_V1,
      nowUtc,
    );
    expect(fear7d!.score).toBeLessThan(20);

    const greedSurge7d = make7dSeries(95, 50, 15, 25);
    const greed7d = parseSerpApiGoogleTrends7dPair(
      greedSurge7d.bull,
      greedSurge7d.bear,
      GOOGLE_TRENDS_KEYWORDS_V1,
      nowUtc,
    );
    expect(greed7d!.score).toBeGreaterThan(80);

    const uiSrc = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'sentiment', 'SentimentDashboard.tsx'),
      'utf8',
    );
    // Page never calls third-party APIs or leaks secrets directly (footer attribution links to farside.co.uk/btc/ are allowed)
    expect(uiSrc).not.toMatch(/fetch\s*\([^)]*(kalshi|polymarket|farside|alternative\.me|twitter|binance)/i);
    for (const forbidden of [
      'api.elections.kalshi.com',
      'gamma-api.polymarket.com',
      'api.alternative.me',
      'api.twitter.com',
      'SUPABASE_SECRET_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'CRON_SECRET',
      'SENTIMENT_INGEST_SECRET',
      'SERPAPI_API_KEY',
    ]) {
      expect(uiSrc).not.toContain(forbidden);
    }
    expect(uiSrc).toContain('Experimental prototype. Not financial advice. Not calibrated.');
    expect(uiSrc).toContain('Cross-check · not scored · 0%');
    expect(uiSrc).toContain('third-party reference, separate uncalibrated scale');
    expect(uiSrc).toContain('10-25% log-below Coinbase spot');
    expect(uiSrc).toContain('Downside strike unavailable');
    expect(uiSrc).not.toContain('27JAN01');
    expect(uiSrc).not.toMatch(/const strikeK = strike \? Math\.round\(strike \/ 1000\) : 40/);
  });
});

const XCHECK_NOW = new Date('2026-12-17T20:58:00Z');
const XCHECK_FETCHED = '2026-12-17T20:58:00Z';
const LEGACY_TICKER = 'KXBTCMINY-27JAN01-40000.00';

function downsideBook(
  spot: number,
  strikes: {
    strike: number;
    oi?: string;
    ticker?: string;
    status?: string;
    ask?: string;
    close?: string;
    strikeType?: string;
    cap?: number | null;
  }[],
) {
  const kalshiMarkets: KalshiRawMarket[] = strikes.map((s) => ({
    ticker: s.ticker ?? `KXBTCMINMON-BTC-99DEC31-${Math.round(s.strike * 100)}`,
    strike_type: s.strikeType ?? 'less',
    cap_strike: s.cap === undefined ? s.strike : s.cap,
    yes_bid_dollars: '0.2000',
    yes_ask_dollars: s.ask ?? '0.2100',
    open_interest_fp: s.oi ?? '1000',
    close_time: s.close ?? '2099-01-01T00:00:00Z',
    status: s.status,
  }));
  const pmMarkets: PolymarketRawMarket[] = strikes.map((s) => ({
    slug: `will-bitcoin-dip-to-${s.strike}-soon`,
    question: `Will Bitcoin dip to $${s.strike.toLocaleString('en-US')}?`,
    bestBid: 0.19,
    bestAsk: 0.2,
    acceptingOrders: true,
  }));
  return computeKalshiCrossCheck({
    kalshiMarkets,
    pmMarkets,
    coinbaseSpot: spot,
    coinbaseFetchedUtc: XCHECK_FETCHED,
    kalshiFetchedUtc: XCHECK_FETCHED,
    pmFetchedUtc: XCHECK_FETCHED,
    nowUtc: XCHECK_NOW,
  });
}

function dashboardHtml(partial: Partial<SentimentTickRow>): string {
  const latest: SentimentTickRow = {
    tick_utc: '2026-12-17T20:45:00Z',
    computed_utc: XCHECK_FETCHED,
    method_version: 'v3.0',
    composite: 36,
    composite_status: 'live',
    live_pillars: 4,
    weights_used: FIXED_WEIGHTS,
    dropped_reasons: {},
    x_pillar: makePillar(46),
    etf_pillar: makePillar(10.6),
    deriv_pillar: makePillar(41),
    pm_pillar: makePillar(46.4),
    kalshi_xcheck: null,
    kalshi_xcheck_ticker: null,
    kalshi_xcheck_strike: null,
    kalshi_xcheck_mid: null,
    pm_xcheck_mid: null,
    divergence_pp: null,
    xcheck_status: 'unavailable',
    xcheck_coinbase_spot: 87500,
    btc_coinbase: 87500,
    btc_binance: 87510,
    altme_fng: 8,
    altme_fng_day: '2026-12-17',
    ...partial,
  };
  const data: SentimentApiResponse = {
    range: '7d',
    latest,
    lastGoodComposite: null,
    series: [],
    altmeDaily: [],
    historyDays: 1,
    meta: {
      method_version: 'v3.0',
      weights: { ...FIXED_WEIGHTS },
      last_updated_utc: latest.computed_utc,
      kalshi_weight: 0,
    },
  };
  return renderToStaticMarkup(createElement(SentimentDashboard, { initialData: data }));
}

describe('dynamic Kalshi downside strike', () => {
  it('reads cap_strike for below contracts and only cent-scales integer month tickers', () => {
    expect(
      parseKalshiStrike({
        ticker: 'KXBTCMINMON-BTC-99DEC31-200000',
        strike_type: 'less',
        cap_strike: 220000,
      }),
    ).toBe(220000);
    expect(
      parseKalshiStrike({
        ticker: 'KXBTCMINMON-BTC-99DEC31-6500000',
        strike_type: 'less',
      }),
    ).toBe(65000);
    expect(
      parseKalshiStrike({
        ticker: 'KXBTCMINY-99JAN01-220000.00',
        strike_type: 'less',
      }),
    ).toBe(220000);
  });

  it('picks the 10-25% log-downside band across spot regimes and ignores the legacy ticker', () => {
    const legacy = {
      strike: 40000,
      oi: '99999999',
      ticker: LEGACY_TICKER,
    };

    // ~$45k: $40k is inside the band and closer to 15% below than $37.5k. $43k is too close to spot.
    const at45 = downsideBook(45_000, [
      { strike: 43000, oi: '9000000' },
      { strike: 40000, oi: '1000', ticker: 'KXBTCMINMON-BTC-99DEC31-4000000' },
      { strike: 37500, oi: '8000000' },
      { strike: 30000, oi: '7000000' },
    ]);
    expect(at45.strike).toBe(40000);
    expect(at45.ticker).not.toBe(LEGACY_TICKER);
    expect(at45.note).toContain('10-25% log-below spot, closest to 15% below');

    // ~$75k: $65k is the band strike. Nearest-below $70k and the legacy $40k contract both lose.
    const at75 = downsideBook(75_000, [
      { strike: 70000, oi: '9000000' },
      { strike: 65000, oi: '100', ticker: 'KXBTCMINMON-BTC-30JUN30-6500000' },
      { strike: 60000, oi: '8000000' },
      legacy,
    ]);
    expect(at75.strike).toBe(65000);
    expect(at75.ticker).toBe('KXBTCMINMON-BTC-30JUN30-6500000');
    expect(at75.note).toContain('closest to 15% below');

    // ~$150k and ~$250k move with spot. Open interest on the legacy contract cannot pull selection back.
    const at150 = downsideBook(150_000, [
      { strike: 140000, oi: '5000000' },
      { strike: 130000, oi: '100' },
      { strike: 120000, oi: '4000000' },
      legacy,
    ]);
    expect(at150.strike).toBe(130000);
    expect(at150.ticker).not.toContain('27JAN01');

    const at250 = downsideBook(250_000, [
      { strike: 240000, oi: '5000000' },
      { strike: 220000, oi: '100' },
      { strike: 200000, oi: '4000000' },
      legacy,
    ]);
    expect(at250.strike).toBe(220000);
    expect(at250.note).toContain('10-25% log-below spot');
  });

  it('falls back to the nearest qualifying strike below spot when the band is empty', () => {
    const fallback = downsideBook(75_000, [
      { strike: 80000, oi: '999999' },
      { strike: 70000, oi: '10', ticker: 'NEAR' },
      { strike: 50000, oi: '999999', ticker: 'DEEP' },
    ]);
    expect(fallback.strike).toBe(70000);
    expect(fallback.ticker).toBe('NEAR');
    expect(fallback.note).toContain('nearest qualifying strike below spot');

    const higherOi = downsideBook(75_000, [
      { strike: 65000, oi: '10', ticker: 'THIN' },
      { strike: 65000, oi: '50', ticker: 'LIQUID' },
    ]);
    expect(higherOi.ticker).toBe('LIQUID');

    const alpha = downsideBook(75_000, [
      { strike: 65000, oi: '50', ticker: 'ZZZ' },
      { strike: 65000, oi: '50', ticker: 'AAA' },
    ]);
    expect(alpha.ticker).toBe('AAA');
  });

  it('drops contracts that are not a live matched downside and never invents a strike without spot', () => {
    const rejected = downsideBook(75_000, [
      { strike: 65000, ticker: 'KXBTC65VS90-99DEC31', oi: '999999' },
      { strike: 65000, strikeType: 'greater', oi: '999999', ticker: 'ABOVE' },
      { strike: 65000, status: 'finalized', oi: '999999', ticker: 'DEAD' },
      { strike: 65000, ask: '0.3000', oi: '999999', ticker: 'WIDE' },
      { strike: 65000, oi: '0', ticker: 'EMPTY' },
      { strike: 65000, close: '2020-01-01T00:00:00Z', oi: '999999', ticker: 'EXPIRED' },
      { strike: 60000, oi: '20', ticker: 'OK' },
    ]);
    expect(rejected.ticker).toBe('OK');
    expect(rejected.strike).toBe(60000);

    const noSpot = computeKalshiCrossCheck({
      kalshiMarkets: [
        {
          ticker: 'KXBTCMINMON-BTC-99DEC31-6500000',
          strike_type: 'less',
          cap_strike: 65000,
          yes_bid_dollars: '0.20',
          yes_ask_dollars: '0.21',
          open_interest_fp: '100',
          close_time: '2099-01-01T00:00:00Z',
        },
      ],
      pmMarkets: [
        {
          slug: 'will-bitcoin-dip-to-65000-soon',
          bestBid: 0.2,
          bestAsk: 0.21,
          acceptingOrders: true,
        },
      ],
      coinbaseSpot: null,
      coinbaseFetchedUtc: XCHECK_FETCHED,
      kalshiFetchedUtc: XCHECK_FETCHED,
      pmFetchedUtc: XCHECK_FETCHED,
      nowUtc: XCHECK_NOW,
    });
    expect(noSpot.status).toBe('unavailable');
    expect(noSpot.strike).toBeNull();
    expect(noSpot.ticker).toBeNull();
  });

  it('keeps the all-history window free of a hardcoded year', () => {
    const now = Date.parse('2035-06-01T00:00:00Z');
    expect(sentimentRangeSinceIso('all', now)).toBeNull();
    expect(sentimentRangeSinceIso('7d', now)).toBe(new Date(now - 7 * 86400_000).toISOString());
    expect(sentimentRangeSinceIso('30d', now)).toBe(new Date(now - 30 * 86400_000).toISOString());
    expect(sentimentRangeSinceIso('intraday', now)).toBe(new Date(now - 24 * 3600_000).toISOString());
  });

  it('renders a real strike and clean unavailable copy, never a fake $40,000', () => {
    const missing = dashboardHtml({});
    expect(missing).toContain('Downside strike unavailable');
    expect(missing).toContain('Polymarket downside contract unavailable');
    expect(missing).toContain('10-25% log-below Coinbase spot');
    expect(missing).not.toContain('$40,000');
    expect(missing).not.toContain('$40k');
    expect(missing).not.toContain(LEGACY_TICKER);

    const high = dashboardHtml({
      kalshi_xcheck_strike: 220000,
      kalshi_xcheck_ticker: 'KXBTCMINMON-BTC-99DEC31-22000000',
      kalshi_xcheck_mid: 0.22,
      pm_xcheck_mid: 0.21,
      divergence_pp: 1,
      xcheck_status: 'aligned',
      xcheck_coinbase_spot: 250000,
      btc_coinbase: 250000,
      kalshi_xcheck: {
        ticker: 'KXBTCMINMON-BTC-99DEC31-22000000',
        strike: 220000,
        kalshi_bid: 0.2,
        kalshi_ask: 0.24,
        kalshi_mid: 0.22,
        kalshi_open_interest: 100,
        kalshi_fetched_utc: XCHECK_FETCHED,
        pm_slug: 'will-bitcoin-dip-to-220000-soon',
        pm_question: null,
        pm_bid: 0.2,
        pm_ask: 0.22,
        pm_mid: 0.21,
        pm_fetched_utc: XCHECK_FETCHED,
        coinbase_spot: 250000,
        coinbase_fetched_utc: XCHECK_FETCHED,
        divergence_pp: 1,
        status: 'aligned',
        note: '10-25% log-below spot, closest to 15% below',
      },
    });
    expect(high).toContain('$220,000');
    expect(high).toContain('Will Bitcoin dip to $220,000?');
    expect(high).not.toContain('$40,000');
    expect(high).not.toContain(LEGACY_TICKER);
  });

  it('leaves no hardcoded strike ticker in the sentiment index sources', () => {
    const roots = [
      'src/lib/sentiment',
      'src/components/sentiment',
      'src/app/btc-sentiment',
      'src/app/api/btc-sentiment',
      'src/app/api/cron',
      'src/app/api/ingest',
    ];
    const files = roots.flatMap((dir) => {
      const abs = path.join(process.cwd(), dir);
      const walk = (current: string): string[] => {
        if (!fs.existsSync(current)) return [];
        return fs.readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
          const full = path.join(current, entry.name);
          if (entry.isDirectory()) return walk(full);
          return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
        });
      };
      return walk(abs);
    });
    const pinned = /KXBTCMINY-27JAN01|preferredTicker|2026-01-01T00:00:00Z/;
    const offenders = files.filter((file) => pinned.test(fs.readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
