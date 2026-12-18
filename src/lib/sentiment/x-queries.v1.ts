/**
 * Versioned X API v2 recent post-count queries (S4, M2).
 * Removes prototype noise ("how to buy", "btc 100k", "btc 80k", "bitcoin 100k"),
 * excludes posts matching both sides, and retains "-is:retweet lang:en".
 * Budget: 5 count queries per hourly run (~120 calls/day).
 */
export const X_QUERY_VERSION = 'x-intent-v1';
export const X_MIN_SAMPLE_24H = 200;

export interface XQuerySpec {
  id: 'greed_core' | 'fear_core' | 'grok_greed' | 'grok_fear' | 'grok_btc_total';
  role: 'greed' | 'fear' | 'diagnostic';
  label: string;
  query: string;
}

export const X_QUERIES_V1: readonly XQuerySpec[] = [
  {
    id: 'greed_core',
    role: 'greed',
    label: 'BTC buy / accumulation intent (excluding sell terms)',
    query:
      '(bitcoin OR btc) ("buying btc" OR "buying bitcoin" OR "bought btc" OR "bought bitcoin" OR "accumulating btc" OR "long btc" OR "bullish btc") -("sell" OR "selling" OR "shorting" OR "bearish") -is:retweet lang:en',
  },
  {
    id: 'fear_core',
    role: 'fear',
    label: 'BTC sell / short intent (excluding buy terms)',
    query:
      '(bitcoin OR btc) ("selling btc" OR "selling bitcoin" OR "sold btc" OR "sold bitcoin" OR "shorting btc" OR "short btc" OR "bearish btc") -("buy" OR "buying" OR "long" OR "bullish") -is:retweet lang:en',
  },
  {
    id: 'grok_greed',
    role: 'greed',
    label: '@grok Bitcoin buy / bottom questions (excluding sell terms)',
    query:
      '@grok (bitcoin OR btc) (buy OR accumulate OR bullish OR long OR bottom) -(sell OR selling OR short OR crash) -is:retweet lang:en',
  },
  {
    id: 'grok_fear',
    role: 'fear',
    label: '@grok Bitcoin sell / crash questions (excluding buy terms)',
    query:
      '@grok (bitcoin OR btc) (sell OR crash OR short OR bearish OR top) -(buy OR buying OR accumulate OR bullish) -is:retweet lang:en',
  },
  {
    id: 'grok_btc_total',
    role: 'diagnostic',
    label: '@grok total BTC posts (diagnostic baseline)',
    query: '@grok (bitcoin OR btc) -is:retweet lang:en',
  },
] as const;
