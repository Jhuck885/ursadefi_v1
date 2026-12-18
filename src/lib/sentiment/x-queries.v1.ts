/**
 * Versioned X API v2 recent post-count queries & Google Trends comparison keywords (S4, M2).
 * Removes @grok queries and noisy terms ("how to buy", "btc 100k", "btc 80k", "bitcoin 100k"),
 * excludes posts matching both sides, and retains "-is:retweet lang:en".
 * X API budget: 2 count queries per run (~48 calls/day hourly, ~24 calls/day every 2h).
 * Google Trends budget: 2 comparative "now 7-d" calls every 8h (bull vs bear separately so buy baseline
 * does not squash crash/sell terms; 6 calls/day = ~180 calls/month inside SerpApi 250/mo free tier).
 */
export const X_QUERY_VERSION = 'x-posts-v2';
export const X_MIN_SAMPLE_24H = 200;

export const GOOGLE_TRENDS_VERSION = 'gtrends-v2';
export const GOOGLE_TRENDS_REFRESH_MS = 8 * 3600_000;

export interface XQuerySpec {
  id: 'greed_core' | 'fear_core';
  role: 'greed' | 'fear';
  label: string;
  query: string;
}

export const X_QUERIES_V1: readonly XQuerySpec[] = [
  {
    id: 'greed_core',
    role: 'greed',
    label: 'BTC buy / accumulation intent on X (excluding sell terms)',
    query:
      '(bitcoin OR btc) ("buying btc" OR "buying bitcoin" OR "bought btc" OR "bought bitcoin" OR "accumulating btc" OR "long btc" OR "bullish btc") -("sell" OR "selling" OR "shorting" OR "bearish") -is:retweet lang:en',
  },
  {
    id: 'fear_core',
    role: 'fear',
    label: 'BTC sell / short intent on X (excluding buy terms)',
    query:
      '(bitcoin OR btc) ("selling btc" OR "selling bitcoin" OR "sold btc" OR "sold bitcoin" OR "shorting btc" OR "short btc" OR "bearish btc") -("buy" OR "buying" OR "long" OR "bullish") -is:retweet lang:en',
  },
] as const;

export interface GoogleTrendTermSpec {
  term: string;
  role: 'greed' | 'fear';
  label: string;
}

export const GOOGLE_TRENDS_KEYWORDS_V1: readonly GoogleTrendTermSpec[] = [
  {
    term: 'buy bitcoin',
    role: 'greed',
    label: 'Bullish retail purchase search interest',
  },
  {
    term: 'bitcoin bull',
    role: 'greed',
    label: 'Bullish cycle search interest',
  },
  {
    term: 'sell bitcoin',
    role: 'fear',
    label: 'Bearish exit/liquidation search interest',
  },
  {
    term: 'bitcoin crash',
    role: 'fear',
    label: 'Bearish downside panic search interest',
  },
] as const;
