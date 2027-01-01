import 'server-only';
import type {
  EtfDailyRow,
  GoogleTrendsSnapshot,
  XHourlyBucket,
} from './types';
import {
  parseFarsideHtml,
  parseSerpApiGoogleTrends7dPair,
  type FuturesBasisContract,
  type KalshiRawMarket,
  type PolymarketRawEvent,
  type SerpApiGoogleTrendsResponse,
  type VenueFundingSample,
} from './scoring';
import {
  GOOGLE_TRENDS_KEYWORDS_V1,
  X_QUERIES_V1,
  X_QUERY_VERSION,
} from './x-queries.v1';

const TIMEOUT_MS = 8000;

export interface FetchAttempt<T> {
  source: string;
  ok: boolean;
  httpStatus: number | null;
  data: T | null;
  fetchedUtc: string;
  error?: string;
}

async function fetchJson<T>(
  source: string,
  url: string,
  init: RequestInit = {},
): Promise<FetchAttempt<T>> {
  const fetchedUtc = new Date().toISOString();
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        source,
        ok: false,
        httpStatus: res.status,
        data: null,
        fetchedUtc,
        error: `HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as T;
    return { source, ok: true, httpStatus: res.status, data, fetchedUtc };
  } catch (err) {
    return {
      source,
      ok: false,
      httpStatus: null,
      data: null,
      fetchedUtc,
      error: err instanceof Error ? err.message : 'fetch error',
    };
  }
}

export async function fetchCoinbaseSpot(): Promise<FetchAttempt<number>> {
  const res = await fetchJson<{ price?: string }>(
    'coinbase_spot',
    'https://api.exchange.coinbase.com/products/BTC-USD/ticker',
  );
  const price = res.data?.price ? Number(res.data.price) : NaN;
  if (!res.ok || !Number.isFinite(price) || price <= 0) {
    return { ...res, ok: false, data: null, error: res.error ?? 'invalid coinbase price' };
  }
  return { ...res, data: price };
}

export async function fetchBinanceSpot(): Promise<FetchAttempt<number>> {
  const res = await fetchJson<{ price?: string }>(
    'binance_spot',
    'https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT',
  );
  const price = res.data?.price ? Number(res.data.price) : NaN;
  if (!res.ok || !Number.isFinite(price) || price <= 0) {
    return { ...res, ok: false, data: null, error: res.error ?? 'invalid binance price' };
  }
  return { ...res, data: price };
}

export async function fetchSofrPct(): Promise<FetchAttempt<{ sofrPct: number; effectiveDate: string }>> {
  const res = await fetchJson<{ refRates?: { percentRate?: number; effectiveDate?: string }[] }>(
    'nyfed_sofr',
    'https://markets.newyorkfed.org/api/rates/secured/sofr/last/1.json',
  );
  const latest = res.data?.refRates?.[0];
  const pct = typeof latest?.percentRate === 'number' ? latest.percentRate : Number(latest?.percentRate);
  if (!res.ok || !Number.isFinite(pct) || !latest?.effectiveDate) {
    return { ...res, ok: false, data: null, error: res.error ?? 'invalid sofr response' };
  }
  return { ...res, data: { sofrPct: pct, effectiveDate: latest.effectiveDate } };
}

export async function fetchAlternativeMe(): Promise<
  FetchAttempt<{ value: number; dayUtc: string }>
> {
  const res = await fetchJson<{ data?: { value?: string; timestamp?: string }[] }>(
    'alternative_me',
    'https://api.alternative.me/fng/?limit=2',
  );
  const row = res.data?.data?.[0];
  const val = row?.value ? Number(row.value) : NaN;
  const tsSec = row?.timestamp ? Number(row.timestamp) : NaN;
  if (!res.ok || !Number.isFinite(val) || !Number.isFinite(tsSec)) {
    return { ...res, ok: false, data: null, error: res.error ?? 'invalid alternative.me response' };
  }
  const dayUtc = new Date(tsSec * 1000).toISOString().slice(0, 10);
  return { ...res, data: { value: Math.round(val), dayUtc } };
}

export async function fetchOkxFunding(): Promise<FetchAttempt<VenueFundingSample[]>> {
  const res = await fetchJson<{ data?: { fundingRate?: string; fundingTime?: string }[] }>(
    'okx_funding',
    'https://www.okx.com/api/v5/public/funding-rate-history?instId=BTC-USD-SWAP&limit=100',
  );
  const samples = (res.data?.data ?? [])
    .map((r) => ({
      timestampMs: Number(r.fundingTime),
      rateDecimal: Number(r.fundingRate),
    }))
    .filter((s) => Number.isFinite(s.timestampMs) && Number.isFinite(s.rateDecimal));
  if (!res.ok || samples.length === 0) {
    return { ...res, ok: false, data: null, error: res.error ?? 'empty okx funding' };
  }
  return { ...res, data: samples };
}

export async function fetchDeribitFunding(nowUtc: Date = new Date()): Promise<FetchAttempt<VenueFundingSample[]>> {
  const endMs = nowUtc.getTime();
  const startMs = endMs - 8 * 86400_000;
  const url = `https://www.deribit.com/api/v2/public/get_funding_rate_history?instrument_name=BTC-PERPETUAL&start_timestamp=${startMs}&end_timestamp=${endMs}`;
  const res = await fetchJson<{ result?: { timestamp?: number; interest_8h?: number; interest_1h?: number }[] }>(
    'deribit_funding',
    url,
  );
  // Deribit returns 1h funding points (`interest_1h` settled hourly, `timestamp` ms)
  const samples = (res.data?.result ?? [])
    .map((r) => ({
      timestampMs: Number(r.timestamp),
      rateDecimal: Number(r.interest_1h ?? r.interest_8h),
    }))
    .filter((s) => Number.isFinite(s.timestampMs) && Number.isFinite(s.rateDecimal));
  if (!res.ok || samples.length === 0) {
    return { ...res, ok: false, data: null, error: res.error ?? 'empty deribit funding' };
  }
  return { ...res, data: samples };
}

export async function fetchKrakenFunding(nowUtc: Date = new Date()): Promise<FetchAttempt<VenueFundingSample[]>> {
  const res = await fetchJson<{
    rates?: { timestamp?: string; relativeFundingRate?: number }[];
  }>(
    'kraken_funding',
    'https://futures.kraken.com/derivatives/api/v3/historicalfundingrates?symbol=PI_XBTUSD',
  );
  const cutoff = nowUtc.getTime() - 8 * 86400_000;
  const samples = (res.data?.rates ?? [])
    .map((r) => ({
      timestampMs: r.timestamp ? new Date(r.timestamp).getTime() : NaN,
      rateDecimal: Number(r.relativeFundingRate),
    }))
    .filter((s) => Number.isFinite(s.timestampMs) && s.timestampMs >= cutoff && Number.isFinite(s.rateDecimal));
  if (!res.ok || samples.length === 0) {
    return { ...res, ok: false, data: null, error: res.error ?? 'empty kraken funding' };
  }
  return { ...res, data: samples };
}

export async function fetchDeribitFuturesBasis(
  nowUtc: Date = new Date(),
): Promise<FetchAttempt<FuturesBasisContract[]>> {
  const res = await fetchJson<{
    result?: {
      instrument_name?: string;
      mark_price?: number;
      underlying_index?: string;
      estimated_delivery_price?: number;
      mid_price?: number;
    }[];
  }>(
    'deribit_futures_basis',
    'https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future',
  );

  if (!res.ok || !Array.isArray(res.data?.result)) {
    return { ...res, ok: false, data: null, error: res.error ?? 'invalid deribit futures' };
  }

  const contracts: FuturesBasisContract[] = [];
  for (const row of res.data.result) {
    const name = row.instrument_name ?? '';
    if (!name || name === 'BTC-PERPETUAL') continue;
    const expiryMs = parseDeribitExpiryMs(name);
    if (!expiryMs) continue;
    const daysToExpiry = (expiryMs - nowUtc.getTime()) / 86400_000;
    if (daysToExpiry <= 1) continue;
    const fut = Number(row.mark_price);
    const idx = Number(row.estimated_delivery_price);
    if (!Number.isFinite(fut) || !Number.isFinite(idx) || idx <= 0) continue;
    const annualisedBasisPct = ((fut / idx - 1) * (365 / daysToExpiry)) * 100;
    contracts.push({ instrument: name, daysToExpiry, annualisedBasisPct });
  }

  if (contracts.length === 0) {
    return { ...res, ok: false, data: null, error: 'no dated deribit futures parsed' };
  }
  return { ...res, data: contracts };
}

function parseDeribitExpiryMs(instrumentName: string): number | null {
  // e.g. BTC-26MAR27 -> 26 Mar, year = 2000 + YY, 08:00 UTC. The two-digit year is not pinned.
  const m = instrumentName.match(/^BTC-(\d{1,2})([A-Z]{3})(\d{2})$/i);
  if (!m) return null;
  const day = Number(m[1]);
  const monMap: Record<string, number> = {
    JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
    JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
  };
  const month = monMap[m[2].toUpperCase()];
  if (month === undefined) return null;
  const year = 2000 + Number(m[3]);
  return Date.UTC(year, month, day, 8, 0, 0);
}

const MONTH_SLUGS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
] as const;

function monthlyTouchSlug(utcYear: number, utcMonthIdx: number): string {
  return `what-price-will-bitcoin-hit-in-${MONTH_SLUGS[utcMonthIdx]}-${utcYear}`;
}

export async function fetchPolymarketEvents(
  nowUtc: Date = new Date(),
): Promise<FetchAttempt<PolymarketRawEvent[]>> {
  const y = nowUtc.getUTCFullYear();
  const m = nowUtc.getUTCMonth();
  const nextY = m === 11 ? y + 1 : y;
  const nextM = (m + 1) % 12;

  const [currRes, nextRes, tagRes] = await Promise.all([
    fetchJson<PolymarketRawEvent[]>(
      'polymarket_gamma_curr',
      `https://gamma-api.polymarket.com/events?slug=${monthlyTouchSlug(y, m)}`,
    ),
    fetchJson<PolymarketRawEvent[]>(
      'polymarket_gamma_next',
      `https://gamma-api.polymarket.com/events?slug=${monthlyTouchSlug(nextY, nextM)}`,
    ),
    fetchJson<PolymarketRawEvent[]>(
      'polymarket_gamma',
      'https://gamma-api.polymarket.com/events?tag_slug=bitcoin&active=true&closed=false&limit=100',
    ),
  ]);

  const byKey = new Map<string, PolymarketRawEvent>();
  for (const res of [currRes, nextRes, tagRes]) {
    if (res.ok && Array.isArray(res.data)) {
      for (const ev of res.data) {
        const key = ev.slug ?? ev.title ?? '';
        if (key && !byKey.has(key)) byKey.set(key, ev);
      }
    }
  }

  if (byKey.size === 0 && !tagRes.ok && !currRes.ok && !nextRes.ok) {
    return {
      source: 'polymarket_gamma',
      ok: false,
      httpStatus: currRes.httpStatus ?? tagRes.httpStatus,
      data: null,
      fetchedUtc: tagRes.fetchedUtc,
      error: currRes.error ?? tagRes.error ?? 'invalid polymarket gamma response',
    };
  }

  return {
    source: 'polymarket_gamma',
    ok: true,
    httpStatus: 200,
    data: Array.from(byKey.values()),
    fetchedUtc: tagRes.fetchedUtc,
  };
}

export async function fetchKalshiMarkets(): Promise<FetchAttempt<KalshiRawMarket[]>> {
  // Series families, not a pinned contract. Open events in each series roll forward
  // with the calendar; strike selection happens later against live Coinbase spot.
  const [yr, mon] = await Promise.all([
    fetchJson<{ events?: { markets?: KalshiRawMarket[] }[] }>(
      'kalshi_yearly',
      'https://api.elections.kalshi.com/trade-api/v2/events?status=open&limit=20&series_ticker=KXBTCMINY&with_nested_markets=true',
    ),
    fetchJson<{ events?: { markets?: KalshiRawMarket[] }[] }>(
      'kalshi_monthly',
      'https://api.elections.kalshi.com/trade-api/v2/events?status=open&limit=20&series_ticker=KXBTCMINMON&with_nested_markets=true',
    ),
  ]);

  const markets: KalshiRawMarket[] = [];
  for (const r of [yr, mon]) {
    if (r.ok && Array.isArray(r.data?.events)) {
      for (const ev of r.data.events) {
        if (Array.isArray(ev.markets)) markets.push(...ev.markets);
      }
    }
  }
  const fetchedUtc = yr.fetchedUtc;
  if (markets.length === 0) {
    return {
      source: 'kalshi_api',
      ok: false,
      httpStatus: yr.httpStatus ?? mon.httpStatus,
      data: null,
      fetchedUtc,
      error: yr.error ?? mon.error ?? 'no kalshi markets returned',
    };
  }
  return {
    source: 'kalshi_api',
    ok: true,
    httpStatus: 200,
    data: markets,
    fetchedUtc,
  };
}

export async function fetchFarsideEtfs(): Promise<FetchAttempt<EtfDailyRow[]>> {
  const fetchedUtc = new Date().toISOString();
  try {
    const res = await fetch('https://farside.co.uk/btc/', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        source: 'farside_etf',
        ok: false,
        httpStatus: res.status,
        data: null,
        fetchedUtc,
        error: `HTTP ${res.status}`,
      };
    }
    const html = await res.text();
    const rows = parseFarsideHtml(html);
    if (rows.length === 0) {
      return {
        source: 'farside_etf',
        ok: false,
        httpStatus: res.status,
        data: null,
        fetchedUtc,
        error: 'no completed ETF rows parsed (possible Cloudflare challenge)',
      };
    }
    return { source: 'farside_etf', ok: true, httpStatus: res.status, data: rows, fetchedUtc };
  } catch (err) {
    return {
      source: 'farside_etf',
      ok: false,
      httpStatus: null,
      data: null,
      fetchedUtc,
      error: err instanceof Error ? err.message : 'farside fetch error',
    };
  }
}

/**
 * Fetches hourly UTC post counts from X API v2 recent counts for the 2 X-post queries (M2, S4).
 */
export async function fetchXApiHourlyBuckets(
  bearerToken: string,
  startUtc: Date,
  endUtc: Date,
): Promise<XHourlyBucket[]> {
  type CountBucket = { start: string; tweet_count: number };
  const byHour = new Map<string, { greed: number; fear: number }>();

  for (const spec of X_QUERIES_V1) {
    const params = new URLSearchParams({
      query: spec.query,
      granularity: 'hour',
      start_time: startUtc.toISOString(),
      end_time: endUtc.toISOString(),
    });
    const res = await fetchJson<{ data?: CountBucket[] }>(
      `x_api_${spec.id}`,
      `https://api.twitter.com/2/tweets/counts/recent?${params.toString()}`,
      { headers: { Authorization: `Bearer ${bearerToken}` } },
    );
    if (!res.ok || !Array.isArray(res.data?.data)) {
      throw new Error(`X API count fetch failed for ${spec.id}: ${res.error ?? res.httpStatus}`);
    }
    for (const row of res.data.data) {
      const isoHour = `${new Date(row.start).toISOString().slice(0, 13)}:00:00Z`;
      const acc = byHour.get(isoHour) ?? { greed: 0, fear: 0 };
      const cnt = Math.max(0, Number(row.tweet_count) || 0);
      if (spec.role === 'greed') acc.greed += cnt;
      else acc.fear += cnt;
      byHour.set(isoHour, acc);
    }
  }

  return Array.from(byHour.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([hour_utc, counts]) => ({
      hour_utc,
      greed_count: counts.greed,
      fear_count: counts.fear,
      grok_btc_total: null,
      query_version: X_QUERY_VERSION,
      source: 'server_x_api',
    }));
}

/**
 * Fetches 7-day Google Trends series in 2 independent comparative requests (bull terms vs. bear terms)
 * so high-baseline buy volume never squashes sell/crash interest, and scores 24h vs. prior 6d surge.
 */
export async function fetchSerpApiGoogleTrends(
  apiKey: string,
  nowUtc: Date = new Date(),
): Promise<FetchAttempt<GoogleTrendsSnapshot>> {
  const fetchedUtc = nowUtc.toISOString();
  const bullQ = GOOGLE_TRENDS_KEYWORDS_V1.filter((k) => k.role === 'greed')
    .map((k) => k.term)
    .join(',');
  const bearQ = GOOGLE_TRENDS_KEYWORDS_V1.filter((k) => k.role === 'fear')
    .map((k) => k.term)
    .join(',');

  const buildUrl = (q: string) => {
    const params = new URLSearchParams({
      engine: 'google_trends',
      q,
      data_type: 'TIMESERIES',
      date: 'now 7-d',
      hl: 'en',
      api_key: apiKey,
    });
    return `https://serpapi.com/search.json?${params.toString()}`;
  };

  const [bullRes, bearRes] = await Promise.all([
    fetchJson<SerpApiGoogleTrendsResponse>('serpapi_google_trends_bull', buildUrl(bullQ)),
    fetchJson<SerpApiGoogleTrendsResponse>('serpapi_google_trends_bear', buildUrl(bearQ)),
  ]);

  const scrub = (err?: string) => (err ? err.replace(/api_key=[^&\s]+/gi, 'api_key=[redacted]') : undefined);
  if (!bullRes.ok || !bullRes.data || !bearRes.ok || !bearRes.data) {
    return {
      source: 'serpapi_google_trends',
      ok: false,
      httpStatus: bullRes.httpStatus ?? bearRes.httpStatus,
      data: null,
      fetchedUtc,
      error: scrub(bullRes.error ?? bearRes.error) ?? 'serpapi request failed',
    };
  }

  const snap = parseSerpApiGoogleTrends7dPair(
    bullRes.data,
    bearRes.data,
    GOOGLE_TRENDS_KEYWORDS_V1,
    nowUtc,
    'serpapi_google_trends',
  );
  if (!snap) {
    return {
      source: 'serpapi_google_trends',
      ok: false,
      httpStatus: bullRes.httpStatus ?? bearRes.httpStatus,
      data: null,
      fetchedUtc,
      error: 'no valid 7d Google Trends timeline points in SerpApi response',
    };
  }
  return {
    source: 'serpapi_google_trends',
    ok: true,
    httpStatus: 200,
    data: snap,
    fetchedUtc: snap.fetched_utc,
  };
}
