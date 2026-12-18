export type PillarStatus = 'live' | 'stale' | 'dropped';
export type CompositeStatus = 'live' | 'degraded' | 'unavailable';
export type PillarKey = 'x' | 'etf' | 'deriv' | 'pm';
export type XCheckStatus = 'aligned' | 'divergent' | 'unavailable';
export type SentimentRange = 'intraday' | '7d' | '30d' | 'all';

export const METHOD_VERSION = 'v3.0';
export const OKX_INTEREST_BASELINE_ANNUAL_PCT = 10.95; // 0.01% per 8h annualized: 0.0001 * 3 * 365 * 100

export const FIXED_WEIGHTS: Record<PillarKey, number> = {
  x: 30,
  etf: 25,
  deriv: 25,
  pm: 20,
} as const;

export const X_FRESHNESS_LIMIT_MS = 2 * 3600_000;
export const TRENDS_FRESHNESS_LIMIT_MS = 12 * 3600_000;
export const DERIV_FRESHNESS_LIMIT_MS = 30 * 60_000;
export const PM_FRESHNESS_LIMIT_MS = 30 * 60_000;
export const KALSHI_FRESHNESS_LIMIT_MS = 30 * 60_000;

export interface PillarReading {
  score: number | null;
  status: PillarStatus;
  source_url: string;
  source_time_utc: string | null;
  fetched_utc: string;
  n_or_liquidity: string | number | null;
  note: string;
  /** Optional extra telemetry displayed in pillar cards (never overrides weights). */
  extra?: Record<string, unknown>;
}

export interface KalshiCrossCheck {
  ticker: string | null;
  strike: number | null;
  kalshi_bid: number | null;
  kalshi_ask: number | null;
  kalshi_mid: number | null;
  kalshi_open_interest: number | null;
  kalshi_fetched_utc: string | null;
  pm_slug: string | null;
  pm_question: string | null;
  pm_bid: number | null;
  pm_ask: number | null;
  pm_mid: number | null;
  pm_fetched_utc: string | null;
  coinbase_spot: number | null;
  coinbase_fetched_utc: string | null;
  divergence_pp: number | null;
  status: XCheckStatus;
  note: string;
}

export interface SentimentTickRow {
  tick_utc: string;
  computed_utc: string;
  method_version: string;
  composite: number | null;
  composite_status: CompositeStatus;
  live_pillars: number;
  weights_used: Partial<Record<PillarKey, number>>;
  dropped_reasons: Record<string, string>;
  x_pillar: PillarReading;
  etf_pillar: PillarReading;
  deriv_pillar: PillarReading;
  pm_pillar: PillarReading;
  kalshi_xcheck: KalshiCrossCheck | null;
  kalshi_xcheck_ticker: string | null;
  kalshi_xcheck_strike: number | null;
  kalshi_xcheck_mid: number | null;
  pm_xcheck_mid: number | null;
  divergence_pp: number | null;
  xcheck_status: XCheckStatus | null;
  xcheck_coinbase_spot: number | null;
  btc_coinbase: number | null;
  btc_binance: number | null;
  altme_fng: number | null;
  altme_fng_day: string | null;
}

export interface XHourlyBucket {
  hour_utc: string;
  greed_count: number;
  fear_count: number;
  grok_btc_total?: number | null;
  query_version?: string;
  source?: string;
}

export interface GoogleTrendTermStat {
  term: string;
  role: 'greed' | 'fear';
  sum: number;
  recent_mean?: number;
  baseline_mean?: number;
  ratio?: number;
}

export interface GoogleTrendsSnapshot {
  score: number;
  greed_sum: number;
  fear_sum: number;
  points: number;
  latest_point_utc: string | null;
  fetched_utc: string;
  query_version: string;
  source: string;
  source_url: string;
  terms: GoogleTrendTermStat[];
  mode?: '7d_surge' | 'raw_ratio';
  bull_ratio?: number;
  bear_ratio?: number;
}

export interface EtfDailyRow {
  day_utc: string;
  total_m: number;
}

export interface SentimentSeriesPoint {
  tick_utc: string;
  composite: number | null;
  composite_status: CompositeStatus;
  x: number | null;
  etf: number | null;
  deriv: number | null;
  pm: number | null;
  btc_coinbase: number | null;
  altme_fng: number | null;
  kalshi_mid?: number | null;
  pm_mid?: number | null;
  divergence_pp?: number | null;
}

export interface SentimentApiResponse {
  range: SentimentRange;
  latest: SentimentTickRow | null;
  lastGoodComposite: {
    score: number;
    tick_utc: string;
  } | null;
  series: SentimentSeriesPoint[];
  altmeDaily: { day_utc: string; altme_fng: number }[];
  historyDays: number;
  meta: {
    method_version: string;
    weights: Record<PillarKey, number>;
    last_updated_utc: string | null;
    kalshi_weight: 0;
  };
}
