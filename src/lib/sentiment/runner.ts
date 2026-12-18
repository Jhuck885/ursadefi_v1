import 'server-only';
import {
  METHOD_VERSION,
  type GoogleTrendsSnapshot,
  type PillarKey,
  type PillarReading,
  type SentimentTickRow,
} from './types';
import {
  combineSocialIntentPillar,
  computeComposite,
  computeKalshiCrossCheck,
  computeSettledFunding7d,
  floorTo15MinUtc,
  interpolateBasis90d,
  scoreDerivatives,
  scoreEtfFlows,
  scoreGoogleTrends,
  scorePolymarketPillar,
  scoreXIntent,
  selectPolymarketEvent,
} from './scoring';
import {
  fetchAlternativeMe,
  fetchBinanceSpot,
  fetchCoinbaseSpot,
  fetchDeribitFunding,
  fetchDeribitFuturesBasis,
  fetchFarsideEtfs,
  fetchKalshiMarkets,
  fetchKrakenFunding,
  fetchOkxFunding,
  fetchPolymarketEvents,
  fetchSerpApiGoogleTrends,
  fetchSofrPct,
} from './fetchers';
import {
  getDailyHistory,
  getLatestGoogleTrendsSnapshot,
  getLatestStoredTick,
  getRecentXHourlyBuckets,
  logFetchStatus,
  maybeSendOpsAlert,
  saveGoogleTrendsSnapshot,
  staleFromPrevious,
  upsertDailyRows,
  upsertTickRow,
} from './store';
import { GOOGLE_TRENDS_REFRESH_MS, GOOGLE_TRENDS_VERSION } from './x-queries.v1';

/**
 * Executes one idempotent 15-minute scoring cycle (cron-triggered only, never on page view).
 */
export async function runSentimentScoringCycle(nowUtc: Date = new Date()): Promise<SentimentTickRow> {
  const tickDate = floorTo15MinUtc(nowUtc);
  const tickUtcIso = tickDate.toISOString();

  // Previous tick + stored DB history
  const [prevTick, xBuckets, dailyHist, logTrendsSnap] = await Promise.all([
    getLatestStoredTick(),
    getRecentXHourlyBuckets(28),
    getDailyHistory(90),
    getLatestGoogleTrendsSnapshot(null),
  ]);

  const prevExtraSnap =
    (prevTick?.x_pillar?.extra as { google_trends?: GoogleTrendsSnapshot } | undefined)?.google_trends ??
    null;
  const cachedTrendsSnap = (() => {
    if (logTrendsSnap && prevExtraSnap) {
      const logMs = Date.parse(logTrendsSnap.fetched_utc);
      const prevMs = Date.parse(prevExtraSnap.fetched_utc);
      return Number.isFinite(prevMs) && (!Number.isFinite(logMs) || prevMs > logMs)
        ? prevExtraSnap
        : logTrendsSnap;
    }
    return logTrendsSnap ?? prevExtraSnap;
  })();
  const serpApiKey = process.env.SERPAPI_API_KEY?.trim();
  const cachedTrendsMs = cachedTrendsSnap ? Date.parse(cachedTrendsSnap.fetched_utc) : NaN;
  const shouldRefreshTrends =
    Boolean(serpApiKey) &&
    (!cachedTrendsSnap ||
      cachedTrendsSnap.query_version !== GOOGLE_TRENDS_VERSION ||
      !Number.isFinite(cachedTrendsMs) ||
      nowUtc.getTime() - cachedTrendsMs >= GOOGLE_TRENDS_REFRESH_MS);

  // Parallel market fetches (each 8s timeout & isolated)
  // Note K5: Kalshi, Coinbase BRTI proxy, and Polymarket run back-to-back in one tight helper
  const [
    binanceRes,
    sofrRes,
    altMeRes,
    okxRes,
    deribitFundRes,
    krakenFundRes,
    deribitBasisRes,
    farsideRes,
    xcheckBundle,
    trendsRes,
  ] = await Promise.all([
    fetchBinanceSpot(),
    fetchSofrPct(),
    fetchAlternativeMe(),
    fetchOkxFunding(),
    fetchDeribitFunding(nowUtc),
    fetchKrakenFunding(nowUtc),
    fetchDeribitFuturesBasis(nowUtc),
    fetchFarsideEtfs(),
    (async () => {
      // K5: Kalshi -> Coinbase BTC-USD (BRTI proxy) -> Polymarket sequentially within ~1s
      const kalshi = await fetchKalshiMarkets();
      const coinbaseBr = await fetchCoinbaseSpot();
      const pm = await fetchPolymarketEvents();
      return { kalshi, coinbaseBr, pm };
    })(),
    shouldRefreshTrends && serpApiKey
      ? fetchSerpApiGoogleTrends(serpApiKey, nowUtc)
      : Promise.resolve(null),
  ]);

  const { kalshi: kalshiRes, coinbaseBr: coinbaseRes, pm: pmRes } = xcheckBundle;

  // Log all external fetches to btc_sentiment_fetch_log
  const fetchEntries = [
    binanceRes,
    sofrRes,
    altMeRes,
    okxRes,
    deribitFundRes,
    krakenFundRes,
    deribitBasisRes,
    farsideRes,
    kalshiRes,
    coinbaseRes,
    pmRes,
    ...(trendsRes ? [trendsRes] : []),
  ];
  await logFetchStatus(
    fetchEntries.map((r) => ({ source: r.source, ok: r.ok, httpStatus: r.httpStatus, message: r.error })),
  );

  if (trendsRes?.ok && trendsRes.data) {
    await saveGoogleTrendsSnapshot(trendsRes.data).catch(() => {});
  }
  const effectiveTrendsSnap = trendsRes?.ok && trendsRes.data ? trendsRes.data : cachedTrendsSnap;

  // Persist daily cache rows (SOFR, completed Farside days, Alternative.me, daily BTC spot)
  const todayUtc = nowUtc.toISOString().slice(0, 10);
  const dailyUpserts: {
    day_utc: string;
    farside_total_m?: number | null;
    farside_complete?: boolean;
    sofr_pct?: number | null;
    altme_fng?: number | null;
    btc_close_utc?: number | null;
  }[] = [];

  if (farsideRes.ok && farsideRes.data) {
    for (const r of farsideRes.data.slice(-65)) {
      dailyUpserts.push({
        day_utc: r.day_utc,
        farside_total_m: r.total_m,
        farside_complete: true,
      });
    }
  }
  dailyUpserts.push({
    day_utc: todayUtc,
    ...(sofrRes.ok && sofrRes.data ? { sofr_pct: sofrRes.data.sofrPct } : {}),
    ...(altMeRes.ok && altMeRes.data ? { altme_fng: altMeRes.data.value } : {}),
    ...(coinbaseRes.ok && coinbaseRes.data ? { btc_close_utc: coinbaseRes.data } : {}),
  });
  await upsertDailyRows(dailyUpserts).catch(() => {});

  // 1) Social & search intent (30%: X posts + Google Trends)
  const xSub = scoreXIntent(xBuckets, nowUtc);
  const trendsSub = scoreGoogleTrends(effectiveTrendsSnap, nowUtc);
  const combinedSocial = combineSocialIntentPillar(xSub, trendsSub, nowUtc);
  const xPillar: PillarReading =
    combinedSocial.score === null && prevTick?.x_pillar?.score != null
      ? staleFromPrevious('x', prevTick, nowUtc, 'No X posts or Google Trends data in window')
      : combinedSocial;

  // 2) US Spot ETF flows (25%) — use freshly fetched Farside rows if unblocked, else stored daily rows
  const effectiveEtfRows =
    farsideRes.ok && farsideRes.data && farsideRes.data.length >= 5
      ? farsideRes.data
      : dailyHist.etfRows;

  // Recompute trailing 60 F5 windows if fresh rows arrived
  const f5Windows = [...dailyHist.trailing60F5];
  if (farsideRes.ok && farsideRes.data && farsideRes.data.length >= 5) {
    const sorted = [...farsideRes.data].sort((a, b) => a.day_utc.localeCompare(b.day_utc));
    f5Windows.length = 0;
    for (let i = 4; i < sorted.length; i += 1) {
      f5Windows.push(
        sorted[i - 4].total_m +
          sorted[i - 3].total_m +
          sorted[i - 2].total_m +
          sorted[i - 1].total_m +
          sorted[i].total_m,
      );
    }
  }

  let etfPillar = scoreEtfFlows(effectiveEtfRows, f5Windows.slice(-60), nowUtc);
  if (!farsideRes.ok && effectiveEtfRows.length < 5) {
    etfPillar = staleFromPrevious('etf', prevTick, nowUtc, `Farside fetch failed (${farsideRes.error ?? 'HTTP error'})`);
  } else if (!farsideRes.ok && etfPillar.status === 'live') {
    // Cached rows used when Farside is temporarily blocked; keep note clear
    etfPillar = {
      ...etfPillar,
      note: `${etfPillar.note} · cached (Farside ${farsideRes.error ?? 'blocked'})`,
    };
  }

  // 3) Derivatives positioning (25%)
  const venues: { name: string; samples: { timestampMs: number; rateDecimal: number }[] }[] = [];
  if (okxRes.ok && okxRes.data) venues.push({ name: 'OKX', samples: okxRes.data });
  if (deribitFundRes.ok && deribitFundRes.data) venues.push({ name: 'Deribit', samples: deribitFundRes.data });
  if (krakenFundRes.ok && krakenFundRes.data) venues.push({ name: 'Kraken', samples: krakenFundRes.data });

  const fundingAgg = computeSettledFunding7d(venues, nowUtc);
  const basis90d = deribitBasisRes.ok && deribitBasisRes.data ? interpolateBasis90d(deribitBasisRes.data) : null;
  const sofrPct = sofrRes.ok && sofrRes.data ? sofrRes.data.sofrPct : dailyHist.latestSofr;

  let derivPillar = scoreDerivatives({
    excessFundingAnnualPct: fundingAgg?.excessAnnualPct ?? null,
    basis90dPct: basis90d,
    sofrPct,
    venuesUsed: fundingAgg?.venuesUsed ?? [],
    sourceTimeUtc: deribitBasisRes.fetchedUtc ?? nowUtc.toISOString(),
    nowUtc,
  });
  if (derivPillar.score === null) {
    derivPillar = staleFromPrevious('deriv', prevTick, nowUtc, derivPillar.note);
  }

  // 4) Prediction markets: Polymarket international touch ladder (20%)
  const binanceSpot = binanceRes.ok ? binanceRes.data : null;
  let pmScored = scorePolymarketPillar({
    events: pmRes.ok && pmRes.data ? pmRes.data : [],
    binanceSpot,
    fetchedAtUtc: pmRes.fetchedUtc,
    nowUtc,
  });
  if (pmScored.pillar.score === null) {
    pmScored = {
      ...pmScored,
      pillar: staleFromPrevious('pm', prevTick, nowUtc, pmScored.pillar.note),
    };
  }

  // Read-only Kalshi CFTC cross-check (0% weight, isolated)
  const pmForXcheck =
    pmScored.selectedEvent?.markets ??
    (() => {
      if (!pmRes.ok || !pmRes.data || !binanceSpot) return [];
      const picked = selectPolymarketEvent(pmRes.data, binanceSpot, nowUtc);
      return 'event' in picked ? picked.event.markets ?? [] : [];
    })();

  const kalshiXcheck = computeKalshiCrossCheck({
    kalshiMarkets: kalshiRes.ok && kalshiRes.data ? kalshiRes.data : [],
    pmMarkets: pmForXcheck,
    coinbaseSpot: coinbaseRes.ok ? coinbaseRes.data : null,
    coinbaseFetchedUtc: coinbaseRes.fetchedUtc,
    kalshiFetchedUtc: kalshiRes.fetchedUtc,
    pmFetchedUtc: pmRes.fetchedUtc,
    nowUtc,
  });

  // Composite (fixed weights 30/25/25/20, never silently re-weighted)
  const pillars: Record<PillarKey, PillarReading> = {
    x: xPillar,
    etf: etfPillar,
    deriv: derivPillar,
    pm: pmScored.pillar,
  };
  const comp = computeComposite(pillars);

  const row: SentimentTickRow = {
    tick_utc: tickUtcIso,
    computed_utc: nowUtc.toISOString(),
    method_version: METHOD_VERSION,
    composite: comp.composite,
    composite_status: comp.composite_status,
    live_pillars: comp.live_pillars,
    weights_used: comp.weights_used,
    dropped_reasons: comp.dropped_reasons,
    x_pillar: xPillar,
    etf_pillar: etfPillar,
    deriv_pillar: derivPillar,
    pm_pillar: pmScored.pillar,
    kalshi_xcheck: kalshiXcheck,
    kalshi_xcheck_ticker: kalshiXcheck.ticker,
    kalshi_xcheck_strike: kalshiXcheck.strike,
    kalshi_xcheck_mid: kalshiXcheck.kalshi_mid,
    pm_xcheck_mid: kalshiXcheck.pm_mid,
    divergence_pp: kalshiXcheck.divergence_pp,
    xcheck_status: kalshiXcheck.status,
    xcheck_coinbase_spot: kalshiXcheck.coinbase_spot,
    btc_coinbase: coinbaseRes.ok ? coinbaseRes.data : prevTick?.btc_coinbase ?? null,
    btc_binance: binanceSpot ?? prevTick?.btc_binance ?? null,
    altme_fng: altMeRes.ok && altMeRes.data ? altMeRes.data.value : prevTick?.altme_fng ?? null,
    altme_fng_day: altMeRes.ok && altMeRes.data ? altMeRes.data.dayUtc : prevTick?.altme_fng_day ?? null,
  };

  await upsertTickRow(row);
  await maybeSendOpsAlert(nowUtc).catch(() => {});

  return row;
}
