import {
  DERIV_FRESHNESS_LIMIT_MS,
  FIXED_WEIGHTS,
  KALSHI_FRESHNESS_LIMIT_MS,
  OKX_INTEREST_BASELINE_ANNUAL_PCT,
  PM_FRESHNESS_LIMIT_MS,
  TRENDS_FRESHNESS_LIMIT_MS,
  X_FRESHNESS_LIMIT_MS,
  type CompositeStatus,
  type EtfDailyRow,
  type GoogleTrendsSnapshot,
  type KalshiCrossCheck,
  type PillarKey,
  type PillarReading,
  type SentimentRange,
  type SentimentSeriesPoint,
  type SentimentTickRow,
  type XHourlyBucket,
} from './types';
import {
  GOOGLE_TRENDS_KEYWORDS_V1,
  GOOGLE_TRENDS_VERSION,
  X_MIN_SAMPLE_24H,
  type GoogleTrendTermSpec,
} from './x-queries.v1';

export function clamp0100(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

export function roundTo(n: number, dp = 2): number {
  const f = Math.pow(10, dp);
  return Math.round(n * f) / f;
}

/**
 * Lower bound for a dashboard range. `all` has no year floor so history stays
 * complete in every future calendar year.
 */
export function sentimentRangeSinceIso(range: SentimentRange, nowMs: number): string | null {
  switch (range) {
    case 'intraday':
      return new Date(nowMs - 24 * 3600_000).toISOString();
    case '7d':
      return new Date(nowMs - 7 * 86400_000).toISOString();
    case '30d':
      return new Date(nowMs - 30 * 86400_000).toISOString();
    case 'all':
      return null;
    default: {
      const unreachable: never = range;
      return unreachable;
    }
  }
}

export function floorTo15MinUtc(date: Date = new Date()): Date {
  const ms = date.getTime();
  const floored = Math.floor(ms / (15 * 60_000)) * (15 * 60_000);
  return new Date(floored);
}

export function floorToHourUtc(date: Date = new Date()): Date {
  const ms = date.getTime();
  const floored = Math.floor(ms / 3600_000) * 3600_000;
  return new Date(floored);
}

/** Display UTC ISO string in US Central Time with explicit "CT" label (M8). */
export function formatCentralTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const formatted = d.toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${formatted} CT`;
}

export function formatCentralTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const formatted = d.toLocaleString('en-US', {
    timeZone: 'America/Chicago',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${formatted} CT`;
}

/**
 * Pillar 1 — X BTC intent (30%) (M1, M2, M7, S4, S8).
 * Sums strictly the rolling 24h window across 00:00 UTC boundary without resetting.
 */
export function scoreXIntent(
  buckets: XHourlyBucket[],
  nowUtc: Date = new Date(),
  sourceUrl = 'https://api.twitter.com/2/tweets/counts/recent',
): PillarReading {
  const nowMs = nowUtc.getTime();
  const fetchedIso = nowUtc.toISOString();
  const cutoffMs = nowMs - 24 * 3600_000;

  const valid = buckets
    .map((b) => ({ ...b, ts: new Date(b.hour_utc).getTime() }))
    .filter((b) => Number.isFinite(b.ts) && b.ts > cutoffMs && b.ts <= nowMs)
    .sort((a, b) => a.ts - b.ts);

  if (valid.length === 0) {
    return {
      score: null,
      status: 'dropped',
      source_url: sourceUrl,
      source_time_utc: null,
      fetched_utc: fetchedIso,
      n_or_liquidity: 0,
      note: 'No X hourly buckets in trailing 24h window',
    };
  }

  let greed = 0;
  let fear = 0;
  for (const b of valid) {
    greed += Math.max(0, b.greed_count);
    fear += Math.max(0, b.fear_count);
  }
  const n = greed + fear;
  const newestTs = valid[valid.length - 1].ts;
  const newestIso = new Date(newestTs).toISOString();
  const isStale = nowMs - newestTs > X_FRESHNESS_LIMIT_MS;

  if (n < X_MIN_SAMPLE_24H) {
    return {
      score: null,
      status: 'dropped',
      source_url: sourceUrl,
      source_time_utc: newestIso,
      fetched_utc: fetchedIso,
      n_or_liquidity: n,
      note: `low sample (N=${n} < ${X_MIN_SAMPLE_24H})`,
      extra: { greed, fear, n, buckets: valid.length },
    };
  }

  const p = greed / n;
  const score = roundTo(clamp0100(100 * p), 2);
  const band95 = roundTo(100 * 1.96 * Math.sqrt((p * (1 - p)) / n), 2);

  return {
    score,
    status: isStale ? 'stale' : 'live',
    source_url: sourceUrl,
    source_time_utc: newestIso,
    fetched_utc: fetchedIso,
    n_or_liquidity: n,
    note: isStale
      ? `Rolling 24h stale (>2h); N=${n}, ±${band95} pts (95% CI)`
      : `Rolling 24h X posts; N=${n}, ±${band95} pts (95% CI)`,
    extra: { greed, fear, n, band95, buckets: valid.length },
  };
}

export interface SerpApiGoogleTrendsResponse {
  interest_over_time?: {
    timeline_data?: {
      timestamp?: string | number;
      partial_data?: boolean;
      values?: {
        query?: string;
        query_index?: number;
        value?: string | number;
        extracted_value?: number | null;
      }[];
    }[];
  };
}

/**
 * Parses SerpApi Google Trends TIMESERIES response (`date=now 1-d`) into a normalised 0-100 snapshot.
 */
export function parseSerpApiGoogleTrends(
  payload: SerpApiGoogleTrendsResponse | null | undefined,
  keywords: readonly GoogleTrendTermSpec[] = GOOGLE_TRENDS_KEYWORDS_V1,
  nowUtc: Date = new Date(),
  source = 'serpapi_google_trends',
  sourceUrl = 'https://serpapi.com/search.json?engine=google_trends&data_type=TIMESERIES',
): GoogleTrendsSnapshot | null {
  const timeline = payload?.interest_over_time?.timeline_data;
  if (!Array.isArray(timeline) || timeline.length === 0 || keywords.length === 0) {
    return null;
  }

  const nowMs = nowUtc.getTime();
  const cutoffMs = nowMs - 24 * 3600_000;
  const maxAllowedMs = nowMs + 15 * 60_000;

  const parsedPts = timeline
    .map((pt) => {
      const tsSec = Number(pt.timestamp);
      const tsMs = Number.isFinite(tsSec) ? tsSec * 1000 : NaN;
      return { pt, tsMs };
    })
    .filter(({ tsMs }) => Number.isFinite(tsMs) && tsMs > cutoffMs && tsMs <= maxAllowedMs)
    .sort((a, b) => a.tsMs - b.tsMs);

  if (parsedPts.length === 0) return null;

  const completePts = parsedPts.filter(({ pt }) => !pt.partial_data);
  const windowPts = completePts.length > 0 ? completePts : parsedPts;

  const sums = keywords.map(() => 0);
  for (const { pt } of windowPts) {
    const vals = Array.isArray(pt.values) ? pt.values : [];
    for (const v of vals) {
      const rawQuery = typeof v.query === 'string' ? v.query.trim().toLowerCase() : '';
      let idx = keywords.findIndex((k) => k.term.toLowerCase() === rawQuery);
      if (idx === -1 && typeof v.query_index === 'number' && v.query_index >= 0 && v.query_index < keywords.length) {
        idx = v.query_index;
      }
      if (idx === -1) continue;
      const numeric =
        typeof v.extracted_value === 'number' && Number.isFinite(v.extracted_value)
          ? v.extracted_value
          : Number(v.value);
      if (Number.isFinite(numeric) && numeric > 0) {
        sums[idx] += numeric;
      }
    }
  }

  let greedSum = 0;
  let fearSum = 0;
  const terms = keywords.map((spec, idx) => {
    const sum = roundTo(sums[idx], 2);
    if (spec.role === 'greed') greedSum += sum;
    else fearSum += sum;
    return { term: spec.term, role: spec.role, sum };
  });

  greedSum = roundTo(greedSum, 2);
  fearSum = roundTo(fearSum, 2);
  const total = greedSum + fearSum;
  if (total <= 0) return null;

  const latestTs = windowPts[windowPts.length - 1].tsMs;
  const fetchedIso = nowUtc.toISOString();

  return {
    score: roundTo(clamp0100((100 * greedSum) / total), 2),
    greed_sum: greedSum,
    fear_sum: fearSum,
    points: windowPts.length,
    latest_point_utc: new Date(latestTs).toISOString(),
    fetched_utc: fetchedIso,
    query_version: GOOGLE_TRENDS_VERSION,
    source,
    source_url: sourceUrl,
    terms,
    mode: 'raw_ratio',
  };
}

/**
 * Parses a pair of independent 7-day SerpApi Google Trends series (bullish vs. bearish separately)
 * so high-baseline buy volume never squashes sell/crash terms to zero, and scores each side's
 * trailing 24h mean relative to its own prior 6-day baseline:
 *   ratio_s = (mean_24h(s) + 1) / (mean_prior_6d(s) + 1)
 *   score   = 50 + 50 * tanh(ln(ratio_bull / ratio_bear) / 0.5)
 */
export function parseSerpApiGoogleTrends7dPair(
  bullPayload: SerpApiGoogleTrendsResponse | null | undefined,
  bearPayload: SerpApiGoogleTrendsResponse | null | undefined,
  keywords: readonly GoogleTrendTermSpec[] = GOOGLE_TRENDS_KEYWORDS_V1,
  nowUtc: Date = new Date(),
  source = 'serpapi_google_trends',
  sourceUrl = 'https://serpapi.com/search.json?engine=google_trends&data_type=TIMESERIES',
): GoogleTrendsSnapshot | null {
  const bullSpecs = keywords.filter((k) => k.role === 'greed');
  const bearSpecs = keywords.filter((k) => k.role === 'fear');
  if (bullSpecs.length === 0 || bearSpecs.length === 0) return null;

  const nowMs = nowUtc.getTime();
  const recentCutoffMs = nowMs - 24 * 3600_000;
  const baseStartMs = nowMs - 7 * 86400_000 - 3600_000;
  const maxAllowedMs = nowMs + 15 * 60_000;

  const computeGroup = (
    payload: SerpApiGoogleTrendsResponse | null | undefined,
    specs: readonly GoogleTrendTermSpec[],
  ) => {
    const timeline = payload?.interest_over_time?.timeline_data;
    if (!Array.isArray(timeline) || timeline.length === 0) return null;

    const allPts = timeline
      .map((pt) => {
        const tsSec = Number(pt.timestamp);
        const tsMs = Number.isFinite(tsSec) ? tsSec * 1000 : NaN;
        return { pt, tsMs };
      })
      .filter(({ tsMs }) => Number.isFinite(tsMs) && tsMs >= baseStartMs && tsMs <= maxAllowedMs)
      .sort((a, b) => a.tsMs - b.tsMs);

    const recentRaw = allPts.filter(({ tsMs }) => tsMs > recentCutoffMs);
    const nonPartialRecent = recentRaw.filter(({ pt }) => !pt.partial_data);
    const recent = nonPartialRecent.length >= 3 ? nonPartialRecent : recentRaw;
    const baseline = allPts.filter(({ tsMs, pt }) => tsMs <= recentCutoffMs && !pt.partial_data);

    if (recent.length < 3 || baseline.length < 12) return null;

    const sumBuckets = (buckets: typeof recent) => {
      const termTotals = specs.map(() => 0);
      let groupTotal = 0;
      for (const { pt } of buckets) {
        const vals = Array.isArray(pt.values) ? pt.values : [];
        for (const v of vals) {
          const rawQuery = typeof v.query === 'string' ? v.query.trim().toLowerCase() : '';
          let idx = specs.findIndex((s) => s.term.toLowerCase() === rawQuery);
          if (idx === -1 && typeof v.query_index === 'number' && v.query_index >= 0 && v.query_index < specs.length) {
            idx = v.query_index;
          }
          if (idx === -1) continue;
          const numeric =
            typeof v.extracted_value === 'number' && Number.isFinite(v.extracted_value)
              ? v.extracted_value
              : Number(v.value);
          if (Number.isFinite(numeric) && numeric > 0) {
            termTotals[idx] += numeric;
            groupTotal += numeric;
          }
        }
      }
      return { termTotals, groupTotal };
    };

    const rec = sumBuckets(recent);
    const base = sumBuckets(baseline);
    const recentMean = rec.groupTotal / recent.length;
    const baseMean = base.groupTotal / baseline.length;
    const ratio = (recentMean + 1) / (baseMean + 1);

    const stats = specs.map((spec, idx) => {
      const tRecent = rec.termTotals[idx] / recent.length;
      const tBase = base.termTotals[idx] / baseline.length;
      return {
        term: spec.term,
        role: spec.role,
        sum: roundTo(rec.termTotals[idx], 2),
        recent_mean: roundTo(tRecent, 2),
        baseline_mean: roundTo(tBase, 2),
        ratio: roundTo((tRecent + 1) / (tBase + 1), 3),
      };
    });

    return {
      ratio,
      recentTotal: roundTo(rec.groupTotal, 2),
      recentCount: recent.length,
      latestTs: recent[recent.length - 1].tsMs,
      stats,
    };
  };

  const bull = computeGroup(bullPayload, bullSpecs);
  const bear = computeGroup(bearPayload, bearSpecs);
  if (!bull || !bear) return null;

  const delta = Math.log(bull.ratio / bear.ratio);
  const score = roundTo(clamp0100(50 + 50 * Math.tanh(delta / 0.5)), 2);
  const latestTs = Math.max(bull.latestTs, bear.latestTs);

  return {
    score,
    greed_sum: bull.recentTotal,
    fear_sum: bear.recentTotal,
    points: Math.min(bull.recentCount, bear.recentCount),
    latest_point_utc: new Date(latestTs).toISOString(),
    fetched_utc: nowUtc.toISOString(),
    query_version: GOOGLE_TRENDS_VERSION,
    source,
    source_url: sourceUrl,
    terms: [...bull.stats, ...bear.stats],
    mode: '7d_surge',
    bull_ratio: roundTo(bull.ratio, 3),
    bear_ratio: roundTo(bear.ratio, 3),
  };
}

/**
 * Scores a stored Google Trends snapshot with 12h freshness checking.
 */
export function scoreGoogleTrends(
  snapshot: GoogleTrendsSnapshot | null | undefined,
  nowUtc: Date = new Date(),
): PillarReading {
  const fetchedIso = nowUtc.toISOString();
  if (!snapshot || !Number.isFinite(snapshot.score)) {
    return {
      score: null,
      status: 'dropped',
      source_url: 'https://trends.google.com/',
      source_time_utc: null,
      fetched_utc: fetchedIso,
      n_or_liquidity: 0,
      note: 'No Google Trends snapshot in window',
    };
  }

  const snapMs = Date.parse(snapshot.fetched_utc);
  const isStale = !Number.isFinite(snapMs) || nowUtc.getTime() - snapMs > TRENDS_FRESHNESS_LIMIT_MS;
  const score = roundTo(clamp0100(snapshot.score), 2);
  const formatPct = (r: number) => `${r >= 1 ? '+' : ''}${Math.round((r - 1) * 100)}%`;
  const termSummary =
    snapshot.mode === '7d_surge' && snapshot.bull_ratio != null && snapshot.bear_ratio != null
      ? `bull ${snapshot.bull_ratio.toFixed(2)}x (${formatPct(snapshot.bull_ratio)}) vs bear ${snapshot.bear_ratio.toFixed(2)}x (${formatPct(snapshot.bear_ratio)})`
      : snapshot.terms?.map((t) => `${t.term}:${Math.round(t.sum)}`).join(', ');

  return {
    score,
    status: isStale ? 'stale' : 'live',
    source_url: snapshot.source_url || 'https://trends.google.com/',
    source_time_utc: snapshot.latest_point_utc ?? snapshot.fetched_utc,
    fetched_utc: snapshot.fetched_utc,
    n_or_liquidity: `${snapshot.points} pts`,
    note: isStale
      ? `Google Trends stale (>12h); ${termSummary || `score ${score}`}`
      : snapshot.mode === '7d_surge'
        ? `24h vs 7d baseline: ${termSummary}`
        : `24h Google Trends (${termSummary || `${snapshot.greed_sum}/${snapshot.fear_sum}`})`,
    extra: {
      google_trends: snapshot,
    },
  };
}

/**
 * Combines Pillar 1 sub-feeds (X posts + Google Trends) at 50/50 when both are live,
 * with explicit visible fallback when only one sub-feed is live (no silent drops).
 */
export function combineSocialIntentPillar(
  xSub: PillarReading,
  trendsSub: PillarReading,
  nowUtc: Date = new Date(),
): PillarReading {
  const fetchedIso = nowUtc.toISOString();
  const xExtra = (xSub.extra ?? {}) as Record<string, unknown>;
  const trendsExtra = (trendsSub.extra ?? {}) as Record<string, unknown>;
  const trendsSnap = (trendsExtra.google_trends as GoogleTrendsSnapshot | undefined) ?? null;

  const xLive = xSub.status === 'live' && xSub.score !== null && Number.isFinite(xSub.score);
  const trendsLive =
    trendsSub.status === 'live' && trendsSub.score !== null && Number.isFinite(trendsSub.score);

  const pickLatestTime = (...isos: (string | null | undefined)[]): string | null => {
    let bestMs = -Infinity;
    let bestIso: string | null = null;
    for (const iso of isos) {
      if (!iso) continue;
      const ms = Date.parse(iso);
      if (Number.isFinite(ms) && ms > bestMs) {
        bestMs = ms;
        bestIso = iso;
      }
    }
    return bestIso;
  };

  const baseExtra = {
    x_score: xSub.score,
    x_status: xSub.status,
    x_note: xSub.note,
    n: xExtra.n ?? null,
    band95: xExtra.band95 ?? null,
    trends_score: trendsSub.score,
    trends_status: trendsSub.status,
    trends_note: trendsSub.note,
    google_trends: trendsSnap,
  };

  if (xLive && trendsLive) {
    const score = roundTo((xSub.score! + trendsSub.score!) / 2, 2);
    return {
      score,
      status: 'live',
      source_url: xSub.source_url,
      source_time_utc: pickLatestTime(xSub.source_time_utc, trendsSub.source_time_utc),
      fetched_utc: fetchedIso,
      n_or_liquidity: `X N=${xExtra.n ?? xSub.n_or_liquidity ?? 0} · GT ${trendsSub.n_or_liquidity ?? 'live'}`,
      note: `50/50 blend: X posts ${xSub.score!.toFixed(1)} (N=${xExtra.n ?? xSub.n_or_liquidity}) + Google Trends ${trendsSub.score!.toFixed(1)}`,
      extra: {
        mode: 'blend_50_50',
        ...baseExtra,
      },
    };
  }

  if (trendsLive) {
    const score = roundTo(trendsSub.score!, 2);
    return {
      score,
      status: 'live',
      source_url: trendsSub.source_url,
      source_time_utc: trendsSub.source_time_utc,
      fetched_utc: fetchedIso,
      n_or_liquidity: `GT ${trendsSub.n_or_liquidity ?? 'live'}`,
      note: `Google Trends only (${score.toFixed(1)}; ${trendsSub.note}) · X posts unavailable (${xSub.note})`,
      extra: {
        mode: 'trends_only_fallback',
        ...baseExtra,
      },
    };
  }

  if (xLive) {
    const score = roundTo(xSub.score!, 2);
    return {
      score,
      status: 'live',
      source_url: xSub.source_url,
      source_time_utc: xSub.source_time_utc,
      fetched_utc: fetchedIso,
      n_or_liquidity: `X N=${xExtra.n ?? xSub.n_or_liquidity ?? 0}`,
      note: `X posts only (${score.toFixed(1)}, N=${xExtra.n ?? xSub.n_or_liquidity}) · Google Trends unavailable (${trendsSub.note})`,
      extra: {
        mode: 'x_only_fallback',
        ...baseExtra,
      },
    };
  }

  // Neither is live — report stale if either carries a stale score, otherwise dropped
  const xHasScore = xSub.score !== null && Number.isFinite(xSub.score);
  const tHasScore = trendsSub.score !== null && Number.isFinite(trendsSub.score);
  if (xHasScore || tHasScore) {
    const staleScore =
      xHasScore && tHasScore
        ? roundTo((xSub.score! + trendsSub.score!) / 2, 2)
        : roundTo((xHasScore ? xSub.score! : trendsSub.score!), 2);
    return {
      score: staleScore,
      status: 'stale',
      source_url: xHasScore ? xSub.source_url : trendsSub.source_url,
      source_time_utc: pickLatestTime(xSub.source_time_utc, trendsSub.source_time_utc),
      fetched_utc: fetchedIso,
      n_or_liquidity: null,
      note: `Stale X posts (${xSub.note}) + Google Trends (${trendsSub.note})`,
      extra: {
        mode: 'stale',
        ...baseExtra,
      },
    };
  }

  return {
    score: null,
    status: 'dropped',
    source_url: xSub.source_url || trendsSub.source_url,
    source_time_utc: null,
    fetched_utc: fetchedIso,
    n_or_liquidity: null,
    note: `X posts (${xSub.note}) and Google Trends (${trendsSub.note}) unavailable`,
    extra: {
      mode: 'unavailable',
      ...baseExtra,
    },
  };
}

/**
 * Parses completed daily US spot BTC ETF flow rows from Farside HTML (S3).
 * Excludes any row containing a dash cell ("-", "—", "–") so partial reporting days never enter F5.
 */
export function parseFarsideHtml(html: string): EtfDailyRow[] {
  const rows: EtfDailyRow[] = [];
  const trMatches = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];

  for (const tr of trMatches) {
    const cellMatches = tr.match(/<t[dh]\b[^>]*>[\s\S]*?<\/t[dh]>/gi);
    if (!cellMatches || cellMatches.length < 3) continue;

    const cells = cellMatches.map((c) =>
      c
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&minus;|&#8722;|&mdash;|&ndash;/gi, '-')
        .replace(/\s+/g, ' ')
        .trim(),
    );

    const dateStr = parseFarsideDate(cells[0]);
    if (!dateStr) continue;

    // S3: skip any row where an ETF column or total contains an unreported dash cell
    const bodyCells = cells.slice(1);
    if (bodyCells.some((v) => v === '-' || v === '--' || v === '')) continue;

    const total = parseFarsideNumber(bodyCells[bodyCells.length - 1]);
    if (total === null) continue;

    rows.push({ day_utc: dateStr, total_m: total });
  }

  return rows.sort((a, b) => a.day_utc.localeCompare(b.day_utc));
}

function parseFarsideDate(raw: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = Date.parse(`${raw} UTC`);
  if (Number.isNaN(parsed)) return null;
  const d = new Date(parsed);
  return d.toISOString().slice(0, 10);
}

function parseFarsideNumber(raw: string): number | null {
  const trimmed = raw.replace(/[,$\s]/g, '');
  if (!trimmed || trimmed === '-') return null;
  const paren = trimmed.match(/^\((.+)\)$/);
  const normalized = paren ? `-${paren[1]}` : trimmed;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Expected most recent US trading day string (YYYY-MM-DD in America/New_York). */
export function lastUsTradingDay(nowUtc: Date): string {
  // Check ET wall-clock date/time; US ETF close settles in evening (~18:00 ET).
  const etParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(nowUtc);

  const get = (t: string) => etParts.find((p) => p.type === t)?.value ?? '';
  const y = Number(get('year'));
  const m = Number(get('month'));
  const day = Number(get('day'));
  const hour = Number(get('hour'));

  let d = new Date(Date.UTC(y, m - 1, day));
  const dow = d.getUTCDay();
  if (dow === 6) {
    d = new Date(d.getTime() - 86400_000);
  } else if (dow === 0) {
    d = new Date(d.getTime() - 2 * 86400_000);
  } else if (hour < 18) {
    // Before evening Farside update, prior US business day is the latest expected close
    const back = dow === 1 ? 3 : 1;
    d = new Date(d.getTime() - back * 86400_000);
  }
  return d.toISOString().slice(0, 10);
}

/** Business-day gap between YYYY-MM-DD dates (Mon-Fri). */
export function usBusinessDaysBetween(olderDay: string, newerDay: string): number {
  const start = new Date(`${olderDay}T00:00:00Z`).getTime();
  const end = new Date(`${newerDay}T00:00:00Z`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  let count = 0;
  for (let t = start + 86400_000; t <= end; t += 86400_000) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) count += 1;
  }
  return count;
}

/**
 * Pillar 2 — US spot ETF flows (25%) (M7, S3).
 * Uses trailing 60-day F5 volatility z-score when >= 60 daily F5 values exist; otherwise provisional 50 + 50*tanh(F5/1000).
 */
export function scoreEtfFlows(
  completedRows: EtfDailyRow[],
  trailing60F5: number[],
  nowUtc: Date = new Date(),
  sourceUrl = 'https://farside.co.uk/btc/',
): PillarReading {
  const fetchedIso = nowUtc.toISOString();
  const sorted = [...completedRows].sort((a, b) => a.day_utc.localeCompare(b.day_utc));

  if (sorted.length < 5) {
    return {
      score: null,
      status: 'dropped',
      source_url: sourceUrl,
      source_time_utc: sorted.length ? `${sorted[sorted.length - 1].day_utc}T21:00:00Z` : null,
      fetched_utc: fetchedIso,
      n_or_liquidity: sorted.length,
      note: `Need at least 5 completed ETF trading days (have ${sorted.length}) · non-primary`,
    };
  }

  const last5 = sorted.slice(-5);
  const f5 = roundTo(last5.reduce((acc, r) => acc + r.total_m, 0), 1);
  const latestDay = last5[last5.length - 1].day_utc;
  const expectedDay = lastUsTradingDay(nowUtc);
  const bizLag = usBusinessDaysBetween(latestDay, expectedDay);
  const isStale = bizLag > 1;

  let score: number;
  let scaleNote: string;
  if (trailing60F5.length >= 60) {
    const win = trailing60F5.slice(-60);
    const mean = win.reduce((s, v) => s + v, 0) / win.length;
    const variance = win.reduce((s, v) => s + (v - mean) ** 2, 0) / win.length;
    const stdev = Math.sqrt(variance);
    const z = stdev > 0 ? (f5 - mean) / stdev : 0;
    score = roundTo(clamp0100(50 + 50 * Math.tanh(z / 1.5)), 4);
    scaleNote = `60d z-score (z=${roundTo(z, 2)})`;
  } else {
    score = roundTo(clamp0100(50 + 50 * Math.tanh(f5 / 1000)), 4);
    scaleNote = `provisional scale (${trailing60F5.length}/60d)`;
  }

  return {
    score,
    status: isStale ? 'stale' : 'live',
    source_url: sourceUrl,
    source_time_utc: `${latestDay}T21:00:00Z`,
    fetched_utc: fetchedIso,
    n_or_liquidity: `${f5 >= 0 ? '+' : ''}${f5.toFixed(1)}M`,
    note: `daily, after US close · as of ${latestDay} US close · ${scaleNote} · non-primary`,
    extra: { f5, latestDay, last5, provisional: trailing60F5.length < 60, nonPrimary: true },
  };
}

/**
 * Annualizes a single settled funding payment rate using its actual interval and subtracts OKX 0.01%/8h baseline (10.95%/yr).
 */
export function annualiseExcessFundingPct(
  rateDecimal: number,
  intervalMs: number,
  baselineAnnualPct = OKX_INTEREST_BASELINE_ANNUAL_PCT,
): number {
  if (!Number.isFinite(rateDecimal) || !Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new Error('Invalid funding payment sample');
  }
  const annualPct = rateDecimal * ((365 * 24 * 3600_000) / intervalMs) * 100;
  return annualPct - baselineAnnualPct;
}

export interface VenueFundingSample {
  timestampMs: number;
  rateDecimal: number;
}

export function computeSettledFunding7d(
  venues: { name: string; samples: VenueFundingSample[] }[],
  nowUtc: Date = new Date(),
): { excessAnnualPct: number; venuesUsed: string[]; newestMs: number | null } | null {
  const cutoffMs = nowUtc.getTime() - 7 * 86400_000;
  const venueMeans: number[] = [];
  const venuesUsed: string[] = [];
  let newestMs: number | null = null;

  for (const venue of venues) {
    const sorted = [...venue.samples]
      .filter((s) => Number.isFinite(s.timestampMs) && Number.isFinite(s.rateDecimal))
      .sort((a, b) => a.timestampMs - b.timestampMs);
    const excessList: number[] = [];
    for (let i = 1; i < sorted.length; i += 1) {
      const curr = sorted[i];
      if (curr.timestampMs < cutoffMs) continue;
      const interval = curr.timestampMs - sorted[i - 1].timestampMs;
      if (interval <= 0 || interval > 48 * 3600_000) continue;
      excessList.push(annualiseExcessFundingPct(curr.rateDecimal, interval));
      if (newestMs === null || curr.timestampMs > newestMs) newestMs = curr.timestampMs;
    }
    if (excessList.length > 0) {
      venueMeans.push(excessList.reduce((a, b) => a + b, 0) / excessList.length);
      venuesUsed.push(venue.name);
    }
  }

  if (venueMeans.length === 0) return null;
  const excessAnnualPct = venueMeans.reduce((a, b) => a + b, 0) / venueMeans.length;
  return { excessAnnualPct, venuesUsed, newestMs };
}

export interface FuturesBasisContract {
  instrument: string;
  daysToExpiry: number;
  annualisedBasisPct: number;
}

/**
 * Linearly interpolates constant-90-day annualized basis between expiries bracketing 90d (S2).
 * Excludes expiries < 20 days when valid bracketing is possible; otherwise uses nearest available brackets.
 */
export function interpolateBasis90d(contracts: FuturesBasisContract[]): number | null {
  const positive = contracts
    .filter((c) => Number.isFinite(c.daysToExpiry) && c.daysToExpiry > 0 && Number.isFinite(c.annualisedBasisPct))
    .sort((a, b) => a.daysToExpiry - b.daysToExpiry);

  if (positive.length === 0) return null;
  const exact = positive.find((c) => Math.abs(c.daysToExpiry - 90) < 1e-6);
  if (exact) return exact.annualisedBasisPct;

  const findBracket = (list: FuturesBasisContract[]) => {
    const below = list.filter((c) => c.daysToExpiry < 90);
    const above = list.filter((c) => c.daysToExpiry > 90);
    if (below.length && above.length) {
      return [below[below.length - 1], above[0]] as const;
    }
    return null;
  };

  const preferred = positive.filter((c) => c.daysToExpiry >= 20);
  const bracket = findBracket(preferred) ?? findBracket(positive);
  if (bracket) {
    const [b1, b2] = bracket;
    const t = (90 - b1.daysToExpiry) / (b2.daysToExpiry - b1.daysToExpiry);
    return b1.annualisedBasisPct + (b2.annualisedBasisPct - b1.annualisedBasisPct) * t;
  }

  // Fallback if all contracts are on one side of 90 days: nearest contract to 90d
  const nearest = [...(preferred.length ? preferred : positive)].sort(
    (a, b) => Math.abs(a.daysToExpiry - 90) - Math.abs(b.daysToExpiry - 90),
  )[0];
  return nearest.annualisedBasisPct;
}

export function scoreFundingComponent(excessFundingAnnualPct: number): number {
  return clamp0100(50 + 50 * Math.tanh(excessFundingAnnualPct / 10));
}

export function scoreBasisComponent(basisAnnualPct: number, sofrPct: number): number {
  return clamp0100(50 + 50 * Math.tanh((basisAnnualPct - sofrPct) / 10));
}

/**
 * Pillar 3 — Derivatives positioning (25%) (M7, S1, S2).
 */
export function scoreDerivatives(input: {
  excessFundingAnnualPct: number | null;
  basis90dPct: number | null;
  sofrPct: number | null;
  venuesUsed?: string[];
  sourceTimeUtc: string | null;
  nowUtc?: Date;
  sourceUrl?: string;
}): PillarReading {
  const nowUtc = input.nowUtc ?? new Date();
  const fetchedIso = nowUtc.toISOString();
  const sourceUrl = input.sourceUrl ?? 'https://www.deribit.com/api/v2/public/get_book_summary_by_currency';

  if (input.excessFundingAnnualPct === null || input.basis90dPct === null || input.sofrPct === null) {
    return {
      score: null,
      status: 'dropped',
      source_url: sourceUrl,
      source_time_utc: input.sourceTimeUtc,
      fetched_utc: fetchedIso,
      n_or_liquidity: input.venuesUsed?.length ?? 0,
      note: 'Missing settled funding, 90d basis, or SOFR baseline',
    };
  }

  const fundingScore = scoreFundingComponent(input.excessFundingAnnualPct);
  const basisScore = scoreBasisComponent(input.basis90dPct, input.sofrPct);
  const pillarScore = roundTo((fundingScore + basisScore) / 2, 1);

  const srcMs = input.sourceTimeUtc ? new Date(input.sourceTimeUtc).getTime() : NaN;
  const isStale = !Number.isFinite(srcMs) || nowUtc.getTime() - srcMs > DERIV_FRESHNESS_LIMIT_MS;

  return {
    score: pillarScore,
    status: isStale ? 'stale' : 'live',
    source_url: sourceUrl,
    source_time_utc: input.sourceTimeUtc,
    fetched_utc: fetchedIso,
    n_or_liquidity: input.venuesUsed?.join(', ') || 'OKX, Deribit',
    note: `Funding ${fundingScore.toFixed(1)} (${input.excessFundingAnnualPct >= 0 ? '+' : ''}${input.excessFundingAnnualPct.toFixed(2)}%/yr) · Basis90d ${basisScore.toFixed(1)} (${input.basis90dPct.toFixed(2)}% vs SOFR ${input.sofrPct.toFixed(2)}%)`,
    extra: {
      fundingScore,
      basisScore,
      excessFundingAnnualPct: roundTo(input.excessFundingAnnualPct, 3),
      basis90dPct: roundTo(input.basis90dPct, 3),
      sofrPct: input.sofrPct,
      venuesUsed: input.venuesUsed ?? [],
    },
  };
}

export interface PolymarketRawMarket {
  slug?: string;
  question?: string;
  groupItemThreshold?: string | number | null;
  groupItemTitle?: string;
  conditionId?: string;
  open?: boolean;
  closed?: boolean;
  active?: boolean;
  acceptingOrders?: boolean;
  bestBid?: number | string | null;
  bestAsk?: number | string | null;
  liquidity?: number | string | null;
  volume?: number | string | null;
}

export interface PolymarketRawEvent {
  id?: string;
  slug?: string;
  title?: string;
  endDate?: string;
  closed?: boolean;
  active?: boolean;
  markets?: PolymarketRawMarket[];
}

export interface NormalizedPmStrike {
  dir: 'up' | 'down';
  strike: number;
  mid: number;
  relSpread: number;
  bid: number;
  ask: number;
  liquidity: number;
  slug: string;
  question: string;
  conditionId: string;
}

/**
 * Extracts numeric BTC strike and direction ("up" = reach/above, "down" = dip/below)
 * primarily from slug or groupItemTitle/question (never relying on groupItemThreshold which is a Gamma sort index).
 */
export function parsePolymarketStrikeAndDir(m: PolymarketRawMarket): { dir: 'up' | 'down'; strike: number } | null {
  const slug = (m.slug ?? '').toLowerCase();
  const groupTitle = (m.groupItemTitle ?? '').toLowerCase();
  const question = (m.question ?? '').toLowerCase();
  const title = `${groupTitle} ${question}`.trim();

  let dir: 'up' | 'down' | null = null;
  if (/(reach|above|hit-\d|over|↑)/.test(slug) || /(↑|reach|above)/.test(title)) dir = 'up';
  if (/(dip|below|under|drop|↓)/.test(slug) || /(↓|dip|below)/.test(title)) dir = 'down';
  if (!dir) return null;

  const parseScaled = (rawNum: string, unit?: string): number => {
    const base = Number(rawNum.replace(/,/g, '').replace(/pt/gi, '.'));
    const mult = unit?.toLowerCase() === 'k' ? 1000 : unit?.toLowerCase() === 'm' ? 1_000_000 : 1;
    return base * mult;
  };

  // Prefer the strike token in the slug ("...-dip-to-{n}k-...", "...-{n}pt5k-...", or a raw dollar token). The year in the slug is ignored.
  const slugMatch = slug.match(/(?:to|above|below|reach|dip|hit)-(\d+(?:(?:\.|pt)\d+)?)(k|m)?(?:-|$)/i);
  let strike: number | null = null;
  if (slugMatch) {
    strike = parseScaled(slugMatch[1], slugMatch[2]);
  } else {
    const dollarMatch = `${question} ${groupTitle}`.match(/\$\s*([0-9][0-9,]*(?:\.\d+)?)\s*(k|m)?/i);
    const arrowMatch = groupTitle.match(/^\s*[↑↓]\s*([0-9][0-9,]*(?:\.\d+)?)\s*(k|m)?/i);
    const match = dollarMatch ?? arrowMatch;
    if (match) {
      strike = parseScaled(match[1], match[2]);
    }
  }

  if (!strike || !Number.isFinite(strike) || strike <= 0) return null;
  return { dir, strike };
}

/**
 * Normalizes and deduplicates Polymarket strikes (M3):
 * requires open/active & acceptingOrders & both bestBid/bestAsk with relative spread <= 30%.
 * Duplicate strikes keep tightest relative spread, then highest liquidity, then deterministic conditionId/slug.
 */
export function normalizePolymarketLadder(markets: PolymarketRawMarket[]): NormalizedPmStrike[] {
  const bestByKey = new Map<string, NormalizedPmStrike>();

  for (const m of markets) {
    if (m.closed === true || m.open === false || m.active === false) continue;
    if (m.acceptingOrders !== true) continue;
    const bid = Number(m.bestBid);
    const ask = Number(m.bestAsk);
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0 || ask < bid) continue;
    const mid = (bid + ask) / 2;
    if (mid <= 0) continue;
    const relSpread = (ask - bid) / mid;
    if (relSpread > 0.30) continue;

    const parsed = parsePolymarketStrikeAndDir(m);
    if (!parsed) continue;
    const liq = Number(m.liquidity);
    const liquidity = Number.isFinite(liq) && liq > 0 ? liq : 0;

    const item: NormalizedPmStrike = {
      dir: parsed.dir,
      strike: parsed.strike,
      mid,
      relSpread,
      bid,
      ask,
      liquidity,
      slug: m.slug ?? '',
      question: m.question ?? '',
      conditionId: m.conditionId ?? '',
    };

    const key = `${item.dir}:${item.strike}`;
    const prev = bestByKey.get(key);
    if (!prev) {
      bestByKey.set(key, item);
      continue;
    }
    const better =
      item.relSpread < prev.relSpread - 1e-9 ||
      (Math.abs(item.relSpread - prev.relSpread) <= 1e-9 &&
        (item.liquidity > prev.liquidity ||
          (item.liquidity === prev.liquidity &&
            `${item.conditionId}:${item.slug}` < `${prev.conditionId}:${prev.slug}`)));
    if (better) bestByKey.set(key, item);
  }

  return Array.from(bestByKey.values()).sort((a, b) => a.strike - b.strike);
}

/** Linear interpolation in log(strike) space. */
export function interpolateLogStrike(strikes: NormalizedPmStrike[], targetStrike: number): number | null {
  if (strikes.length < 2 || targetStrike <= 0) return null;
  const sorted = [...strikes].sort((a, b) => a.strike - b.strike);
  if (targetStrike < sorted[0].strike || targetStrike > sorted[sorted.length - 1].strike) {
    return null;
  }
  const exact = sorted.find((s) => Math.abs(s.strike - targetStrike) < 1e-6);
  if (exact) return exact.mid;

  const logTarget = Math.log(targetStrike);
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (targetStrike >= a.strike && targetStrike <= b.strike) {
      const la = Math.log(a.strike);
      const lb = Math.log(b.strike);
      const t = lb === la ? 0 : (logTarget - la) / (lb - la);
      return a.mid + (b.mid - a.mid) * t;
    }
  }
  return null;
}

export function driftlessNeutral(k: number): number {
  return 1 / (1 + Math.exp(k));
}

export function scorePolymarketFromTouchProbs(input: {
  k10: { pu: number; pd: number };
  k20: { pu: number; pd: number };
}): {
  score: number;
  k10: { share: number; neutral: number; score: number };
  k20: { share: number; neutral: number; score: number };
} {
  const calc = (k: number, pu: number, pd: number) => {
    const denom = pu + pd;
    const share = denom > 0 ? pu / denom : 0.5;
    const neutral = driftlessNeutral(k);
    const sc = clamp0100(100 * share - 100 * neutral + 50);
    return {
      share: roundTo(share * 100, 2),
      neutral: roundTo(neutral * 100, 2),
      score: roundTo(sc, 2),
    };
  };

  const p10 = calc(0.10, input.k10.pu, input.k10.pd);
  const p20 = calc(0.20, input.k20.pu, input.k20.pd);
  const meanScore = roundTo((p10.score + p20.score) / 2, 1);
  return { score: meanScore, k10: p10, k20: p20 };
}

function eventBracketsK(ladder: NormalizedPmStrike[], spotBinance: number): boolean {
  const ups = ladder.filter((s) => s.dir === 'up');
  const downs = ladder.filter((s) => s.dir === 'down');
  return (
    interpolateLogStrike(ups, spotBinance * Math.exp(0.10)) !== null &&
    interpolateLogStrike(downs, spotBinance * Math.exp(-0.10)) !== null &&
    interpolateLogStrike(ups, spotBinance * Math.exp(0.20)) !== null &&
    interpolateLogStrike(downs, spotBinance * Math.exp(-0.20)) !== null
  );
}

const MONTH_NAME_RE =
  /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b/i;

/**
 * Selects the active monthly Polymarket touch-ladder event by UTC endDate (M4).
 * Requires a calendar month name so annual events ("hit in {year}") that share a Dec 31 endDate never match.
 * Within 72h of expiry, rolls to next month's event if it brackets both k=0.10 and k=0.20; otherwise drops cleanly.
 */
export function selectPolymarketEvent(
  events: PolymarketRawEvent[],
  spotBinance: number,
  nowUtc: Date = new Date(),
): { event: PolymarketRawEvent; ladder: NormalizedPmStrike[]; rolledOver: boolean } | { dropReason: string } {
  const nowMs = nowUtc.getTime();
  const candidates = events
    .filter((e) => {
      if (e.closed) return false;
      const title = (e.title ?? '').toLowerCase();
      const slug = (e.slug ?? '').toLowerCase();
      const matchesMonthlyPhrase =
        title.includes('what price will bitcoin hit in') || slug.includes('what-price-will-bitcoin-hit-in');
      const hasMonthName = MONTH_NAME_RE.test(title) || MONTH_NAME_RE.test(slug.replace(/-/g, ' '));
      if (!matchesMonthlyPhrase || !hasMonthName || !e.endDate) return false;
      const endMs = new Date(e.endDate).getTime();
      return Number.isFinite(endMs) && endMs > nowMs;
    })
    .sort((a, b) => {
      const diff = new Date(a.endDate!).getTime() - new Date(b.endDate!).getTime();
      if (diff !== 0) return diff;
      return (a.slug ?? '').localeCompare(b.slug ?? '');
    });

  if (candidates.length === 0) {
    return { dropReason: 'No active non-expired monthly Polymarket Bitcoin touch event' };
  }

  const first = candidates[0];
  const timeLeftMs = new Date(first.endDate!).getTime() - nowMs;
  if (timeLeftMs <= 72 * 3600_000) {
    const next = candidates[1];
    if (next) {
      const nextLadder = normalizePolymarketLadder(next.markets ?? []);
      if (eventBracketsK(nextLadder, spotBinance)) {
        return { event: next, ladder: nextLadder, rolledOver: true };
      }
    }
    return { dropReason: 'Within 72h of expiry and next monthly event lacks ±20% brackets' };
  }

  const ladder = normalizePolymarketLadder(first.markets ?? []);
  if (!eventBracketsK(ladder, spotBinance)) {
    return { dropReason: 'Active monthly Polymarket event missing bracketing strikes around Binance spot' };
  }
  return { event: first, ladder, rolledOver: false };
}

/**
 * Pillar 4 — Polymarket international monthly touch ladder (20%) (M3, M4, M5, M7).
 */
export function scorePolymarketPillar(input: {
  events: PolymarketRawEvent[];
  binanceSpot: number | null;
  fetchedAtUtc?: string;
  nowUtc?: Date;
}): { pillar: PillarReading; selectedEvent: PolymarketRawEvent | null; ladder: NormalizedPmStrike[] } {
  const nowUtc = input.nowUtc ?? new Date();
  const fetchedIso = input.fetchedAtUtc ?? nowUtc.toISOString();
  const sourceUrl = 'https://gamma-api.polymarket.com/events';

  if (!input.binanceSpot || !Number.isFinite(input.binanceSpot) || input.binanceSpot <= 0) {
    return {
      pillar: {
        score: null,
        status: 'dropped',
        source_url: sourceUrl,
        source_time_utc: null,
        fetched_utc: fetchedIso,
        n_or_liquidity: null,
        note: 'Missing Binance BTC/USDT spot anchor',
      },
      selectedEvent: null,
      ladder: [],
    };
  }

  const picked = selectPolymarketEvent(input.events, input.binanceSpot, nowUtc);
  if ('dropReason' in picked) {
    return {
      pillar: {
        score: null,
        status: 'dropped',
        source_url: sourceUrl,
        source_time_utc: null,
        fetched_utc: fetchedIso,
        n_or_liquidity: null,
        note: picked.dropReason,
      },
      selectedEvent: null,
      ladder: [],
    };
  }

  const ups = picked.ladder.filter((s) => s.dir === 'up');
  const downs = picked.ladder.filter((s) => s.dir === 'down');
  const pu10 = interpolateLogStrike(ups, input.binanceSpot * Math.exp(0.10))!;
  const pd10 = interpolateLogStrike(downs, input.binanceSpot * Math.exp(-0.10))!;
  const pu20 = interpolateLogStrike(ups, input.binanceSpot * Math.exp(0.20))!;
  const pd20 = interpolateLogStrike(downs, input.binanceSpot * Math.exp(-0.20))!;

  const scored = scorePolymarketFromTouchProbs({
    k10: { pu: pu10, pd: pd10 },
    k20: { pu: pu20, pd: pd20 },
  });

  const totalLiq = Math.round(picked.ladder.reduce((sum, m) => sum + m.liquidity, 0));
  const fetchedMs = new Date(fetchedIso).getTime();
  const isStale = !Number.isFinite(fetchedMs) || nowUtc.getTime() - fetchedMs > PM_FRESHNESS_LIMIT_MS;

  return {
    pillar: {
      score: scored.score,
      status: isStale ? 'stale' : 'live',
      source_url: sourceUrl,
      source_time_utc: fetchedIso,
      fetched_utc: fetchedIso,
      n_or_liquidity: `$${totalLiq.toLocaleString('en-US')}`,
      note: `${picked.event.title ?? 'Polymarket monthly'} (Polymarket intl, Binance $${input.binanceSpot.toLocaleString('en-US', { maximumFractionDigits: 2 })})${picked.rolledOver ? ' · 72h rollover' : ''}`,
      extra: {
        venue: 'polymarket_international',
        spot_binance: input.binanceSpot,
        event_slug: picked.event.slug,
        end_date_utc: picked.event.endDate,
        rolledOver: picked.rolledOver,
        pairs: {
          k10: { k: 0.10, pu: roundTo(pu10, 4), pd: roundTo(pd10, 4), ...scored.k10 },
          k20: { k: 0.20, pu: roundTo(pu20, 4), pd: roundTo(pd20, 4), ...scored.k20 },
        },
      },
    },
    selectedEvent: picked.event,
    ladder: picked.ladder,
  };
}

export interface KalshiRawMarket {
  ticker?: string;
  strike_type?: string;
  /** Threshold for greater/above contracts. Live "less" markets usually leave this null. */
  floor_strike?: number | null;
  /** Threshold for less/below contracts. This is the dollar strike on live Kalshi minimum markets. */
  cap_strike?: number | null;
  yes_bid?: number | null;
  yes_ask?: number | null;
  yes_bid_dollars?: string | number | null;
  yes_ask_dollars?: string | number | null;
  open_interest?: number | null;
  open_interest_fp?: string | number | null;
  volume?: number | null;
  volume_fp?: string | number | null;
  close_time?: string | null;
  expiration_time?: string | null;
  status?: string;
}

/**
 * Log-moneyness band for the read-only Kalshi downside cross-check.
 * k = ln(coinbaseSpot / strike). Pillar 4 scores Polymarket touches at k = 0.10 and k = 0.20.
 * The cross-check is unscored, but it watches that same downside region:
 * primary band k in [0.10, 0.25] (~9.5% to ~22.1% below spot), winner closest to k = 0.15.
 * The 0.25 cap sits just past the 20% pillar anchor so a discrete strike grid still qualifies.
 */
export const KALSHI_XCHECK_K_MIN = 0.10;
export const KALSHI_XCHECK_K_MAX = 0.25;
export const KALSHI_XCHECK_K_TARGET = 0.15;

const KALSHI_TERMINAL_STATUSES = new Set([
  'finalized',
  'closed',
  'determined',
  'settled',
  'inactive',
]);

export function parseKalshiNumber(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function positiveStrike(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Dollar strike for a Kalshi BTC minimum contract.
 * Live "less" markets publish the threshold on cap_strike and leave floor_strike null,
 * so cap_strike wins for those. The ticker suffix is only a fallback:
 * a decimal suffix is dollars; an integer KXBTCMINMON suffix >= 500_000 with no decimal
 * is cent-scaled (divide by 100). The suffix is never a pinned strike.
 */
export function parseKalshiStrike(m: KalshiRawMarket): number | null {
  if (m.strike_type === 'less') {
    const cap = positiveStrike(m.cap_strike);
    if (cap !== null) return cap;
  }
  const floor = positiveStrike(m.floor_strike);
  if (floor !== null) return floor;
  const cap = positiveStrike(m.cap_strike);
  if (cap !== null) return cap;

  const ticker = m.ticker ?? '';
  const suffix = ticker.match(/-(\d+(?:\.\d+)?)$/);
  if (!suffix) return null;
  const raw = Number(suffix[1]);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (!suffix[1].includes('.') && ticker.includes('KXBTCMINMON') && raw >= 500_000) {
    return raw / 100;
  }
  return raw;
}

/**
 * Computes Kalshi read-only CFTC cross-check (0% weight, never enters Pillar 4 or composite) (K5).
 * Reads live Kalshi fixed-point fields (`open_interest_fp`, `yes_bid_dollars`, `close_time`) with numeric fallbacks.
 *
 * Strike selection is fully dynamic. Nothing is pinned to a ticker, dollar strike, or expiry.
 * A contract qualifies only when all of these hold:
 * - strike_type === 'less' (a below/downside contract)
 * - ticker is not a race (KXBTC*VS*)
 * - status is not finalized, closed, settled, determined, or inactive
 * - spread <= 5 cents, open interest > 0, and close/expiration is still in the future
 * - an open Polymarket downside contract exists at the same strike
 * - strike < live Coinbase BTC-USD spot
 *
 * Primary choice: log-moneyness k = ln(spot / strike) inside [0.10, 0.25], closest to 0.15
 * (the midpoint of Pillar 4's 10% and 20% downside anchors). If that band is empty, use the
 * nearest qualifying strike strictly below spot. Ties go to higher open interest, then ticker.
 */
export function computeKalshiCrossCheck(input: {
  kalshiMarkets: KalshiRawMarket[];
  pmMarkets: PolymarketRawMarket[];
  coinbaseSpot: number | null;
  coinbaseFetchedUtc: string | null;
  kalshiFetchedUtc: string | null;
  pmFetchedUtc: string | null;
  nowUtc?: Date;
}): KalshiCrossCheck {
  const nowUtc = input.nowUtc ?? new Date();

  const makeUnavailable = (reason: string): KalshiCrossCheck => ({
    ticker: null,
    strike: null,
    kalshi_bid: null,
    kalshi_ask: null,
    kalshi_mid: null,
    kalshi_open_interest: null,
    kalshi_fetched_utc: input.kalshiFetchedUtc,
    pm_slug: null,
    pm_question: null,
    pm_bid: null,
    pm_ask: null,
    pm_mid: null,
    pm_fetched_utc: input.pmFetchedUtc,
    coinbase_spot: input.coinbaseSpot,
    coinbase_fetched_utc: input.coinbaseFetchedUtc,
    divergence_pp: null,
    status: 'unavailable',
    note: reason,
  });

  // Never use race contracts (KXBTC*VS*)
  const nonRace = input.kalshiMarkets.filter((m) => !/KXBTC\w*VS/i.test(m.ticker ?? ''));

  const pmDowns = new Map<number, PolymarketRawMarket & { bid: number; ask: number; mid: number }>();
  for (const pm of input.pmMarkets) {
    if (pm.closed === true || pm.acceptingOrders === false) continue;
    const parsed = parsePolymarketStrikeAndDir(pm);
    if (!parsed || parsed.dir !== 'down') continue;
    const bid = Number(pm.bestBid);
    const ask = Number(pm.bestAsk);
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0 || ask < bid) continue;
    const prev = pmDowns.get(parsed.strike);
    const spread = ask - bid;
    if (!prev || spread < prev.ask - prev.bid) {
      pmDowns.set(parsed.strike, { ...pm, bid, ask, mid: (bid + ask) / 2 });
    }
  }

  const qualifyKalshi = (m: KalshiRawMarket) => {
    if (m.strike_type !== 'less') return null;
    if (m.status && KALSHI_TERMINAL_STATUSES.has(m.status.toLowerCase())) return null;
    const strike = parseKalshiStrike(m);
    if (!strike) return null;
    const bid = parseKalshiNumber(m.yes_bid_dollars) ?? (typeof m.yes_bid === 'number' ? m.yes_bid / 100 : null);
    const ask = parseKalshiNumber(m.yes_ask_dollars) ?? (typeof m.yes_ask === 'number' ? m.yes_ask / 100 : null);
    const oi = parseKalshiNumber(m.open_interest_fp) ?? parseKalshiNumber(m.open_interest);
    if (bid === null || ask === null || bid <= 0 || ask <= 0 || ask < bid) return null;
    if (ask - bid > 0.05 + 1e-9) return null; // spread <= 5c
    if (oi === null || oi <= 0) return null;
    const closeIso = m.close_time ?? m.expiration_time;
    if (closeIso && new Date(closeIso).getTime() <= nowUtc.getTime()) return null;
    const pm = pmDowns.get(strike);
    if (!pm) return null;
    return { m, strike, bid, ask, mid: (bid + ask) / 2, oi, pm };
  };

  // Freshness check (> 30 min -> unavailable)
  const kMs = input.kalshiFetchedUtc ? new Date(input.kalshiFetchedUtc).getTime() : NaN;
  const pMs = input.pmFetchedUtc ? new Date(input.pmFetchedUtc).getTime() : NaN;
  if (
    !Number.isFinite(kMs) ||
    !Number.isFinite(pMs) ||
    nowUtc.getTime() - kMs > KALSHI_FRESHNESS_LIMIT_MS ||
    nowUtc.getTime() - pMs > KALSHI_FRESHNESS_LIMIT_MS
  ) {
    return makeUnavailable('Cross-check quote stale (> 30 min) or missing');
  }

  const spot = input.coinbaseSpot;
  if (spot === null || !Number.isFinite(spot) || spot <= 0) {
    return makeUnavailable('Missing Coinbase BTC-USD spot; cannot place a downside strike');
  }

  // Dynamic rule (no pinned ticker, strike, or expiry):
  // 1. Keep qualifying contracts strictly below live Coinbase spot.
  // 2. Prefer the primary band k = ln(spot/strike) in [K_MIN, K_MAX], closest to K_TARGET.
  // 3. If that band is empty, fall back to the nearest qualifying strike below spot.
  // Ties break to higher open interest, then ticker, so the result is deterministic.
  const belowSpot = nonRace
    .map(qualifyKalshi)
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .filter((x) => x.strike < spot);

  const inBand = belowSpot.filter((x) => {
    const k = Math.log(spot / x.strike);
    return k >= KALSHI_XCHECK_K_MIN - 1e-9 && k <= KALSHI_XCHECK_K_MAX + 1e-9;
  });
  const mode: 'band' | 'nearest_below_spot' = inBand.length > 0 ? 'band' : 'nearest_below_spot';
  const pool = inBand.length > 0 ? inBand : belowSpot;
  const chosen = [...pool].sort((a, b) => {
    if (mode === 'band') {
      const da = Math.abs(Math.log(spot / a.strike) - KALSHI_XCHECK_K_TARGET);
      const db = Math.abs(Math.log(spot / b.strike) - KALSHI_XCHECK_K_TARGET);
      if (Math.abs(da - db) > 1e-9) return da - db;
    } else if (a.strike !== b.strike) {
      return b.strike - a.strike;
    }
    if (b.oi !== a.oi) return b.oi - a.oi;
    return (a.m.ticker ?? '').localeCompare(b.m.ticker ?? '');
  })[0] ?? null;

  if (!chosen) {
    return makeUnavailable('No qualifying liquid Kalshi downside contract matching Polymarket strike');
  }

  const divergencePp = roundTo((chosen.mid - chosen.pm.mid) * 100, 1);
  const status = Math.abs(divergencePp) <= 5 ? 'aligned' : 'divergent';
  const selectionLabel =
    mode === 'band'
      ? '10-25% log-below spot, closest to 15% below'
      : 'nearest qualifying strike below spot';

  return {
    ticker: chosen.m.ticker ?? null,
    strike: chosen.strike,
    kalshi_bid: roundTo(chosen.bid, 4),
    kalshi_ask: roundTo(chosen.ask, 4),
    kalshi_mid: roundTo(chosen.mid, 4),
    kalshi_open_interest: roundTo(chosen.oi, 2),
    kalshi_fetched_utc: input.kalshiFetchedUtc,
    pm_slug: chosen.pm.slug ?? null,
    pm_question: chosen.pm.question ?? null,
    pm_bid: roundTo(chosen.pm.bid, 4),
    pm_ask: roundTo(chosen.pm.ask, 4),
    pm_mid: roundTo(chosen.pm.mid, 4),
    pm_fetched_utc: input.pmFetchedUtc,
    coinbase_spot: input.coinbaseSpot,
    coinbase_fetched_utc: input.coinbaseFetchedUtc,
    divergence_pp: divergencePp,
    status,
    note: `Read-only 0% weight cross-check · ${status} (${divergencePp >= 0 ? '+' : ''}${divergencePp.toFixed(1)} pp) · ${selectionLabel}`,
  };
}

/**
 * Computes composite from the 4 pillars with zero silent re-weighting (M6):
 * - 4 live -> 'live', fixed weights {30, 25, 25, 20}
 * - 3 live -> 'degraded', explicit renormalized weights_used & dropped_reasons
 * - <3 live -> 'unavailable', composite = null, no division by zero
 * Stale pillars are NOT counted as live.
 */
export function computeComposite(
  pillars: Record<PillarKey, PillarReading>,
  weights: Record<PillarKey, number> = FIXED_WEIGHTS,
): {
  composite: number | null;
  composite_status: CompositeStatus;
  live_pillars: number;
  weights_used: Partial<Record<PillarKey, number>>;
  dropped_reasons: Record<string, string>;
} {
  const keys: PillarKey[] = ['x', 'etf', 'deriv', 'pm'];
  const liveKeys: PillarKey[] = [];
  const dropped_reasons: Record<string, string> = {};

  for (const k of keys) {
    const p = pillars[k];
    if (p.status === 'live' && p.score !== null && Number.isFinite(p.score)) {
      liveKeys.push(k);
    } else {
      dropped_reasons[k] = `${p.status}: ${p.note || 'unavailable'}`;
    }
  }

  const live_pillars = liveKeys.length;

  if (live_pillars < 3) {
    return {
      composite: null,
      composite_status: 'unavailable',
      live_pillars,
      weights_used: {},
      dropped_reasons,
    };
  }

  if (live_pillars === 4) {
    const totalWeight = keys.reduce((s, k) => s + weights[k], 0);
    if (totalWeight <= 0) {
      return {
        composite: null,
        composite_status: 'unavailable',
        live_pillars: 0,
        weights_used: {},
        dropped_reasons: { ...dropped_reasons, composite: 'zero weight sum' },
      };
    }
    const raw = keys.reduce((s, k) => s + (pillars[k].score ?? 0) * weights[k], 0) / totalWeight;
    return {
      composite: roundTo(raw, 2),
      composite_status: 'live',
      live_pillars: 4,
      weights_used: { ...weights },
      dropped_reasons,
    };
  }

  // Exactly 3 live -> explicitly degraded with normalized weights_used
  const liveWeightSum = liveKeys.reduce((s, k) => s + weights[k], 0);
  if (liveWeightSum <= 0) {
    return {
      composite: null,
      composite_status: 'unavailable',
      live_pillars,
      weights_used: {},
      dropped_reasons,
    };
  }

  const weights_used: Partial<Record<PillarKey, number>> = {};
  let raw = 0;
  for (const k of liveKeys) {
    weights_used[k] = roundTo((weights[k] / liveWeightSum) * 100, 2);
    raw += ((pillars[k].score ?? 0) * weights[k]) / liveWeightSum;
  }

  return {
    composite: roundTo(raw, 2),
    composite_status: 'degraded',
    live_pillars: 3,
    weights_used,
    dropped_reasons,
  };
}

/**
 * Downsamples raw 15-min ticks to one tick per UTC hour (last tick of each hour) for 7d/30d/all (M8, S7).
 * Intraday keeps every 15-min tick.
 */
export function downsampleTicks(
  ticks: SentimentTickRow[],
  range: 'intraday' | '7d' | '30d' | 'all',
): SentimentSeriesPoint[] {
  const sorted = [...ticks].sort((a, b) => a.tick_utc.localeCompare(b.tick_utc));

  const toNum = (v: number | string | null | undefined): number | null => {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  const toPoint = (t: SentimentTickRow): SentimentSeriesPoint => ({
    tick_utc: t.tick_utc,
    composite: t.composite,
    composite_status: t.composite_status,
    x: t.x_pillar?.score ?? null,
    etf: t.etf_pillar?.score ?? null,
    deriv: t.deriv_pillar?.score ?? null,
    pm: t.pm_pillar?.score ?? null,
    btc_coinbase: t.btc_coinbase ?? null,
    altme_fng: t.altme_fng ?? null,
    kalshi_mid: toNum(t.kalshi_xcheck_mid ?? t.kalshi_xcheck?.kalshi_mid),
    pm_mid: toNum(t.pm_xcheck_mid ?? t.kalshi_xcheck?.pm_mid),
    divergence_pp: toNum(t.divergence_pp ?? t.kalshi_xcheck?.divergence_pp),
  });

  if (range === 'intraday') {
    return sorted.map(toPoint);
  }

  const byHour = new Map<string, SentimentTickRow>();
  for (const t of sorted) {
    const d = new Date(t.tick_utc);
    if (Number.isNaN(d.getTime())) continue;
    const hourKey = `${d.toISOString().slice(0, 13)}:00:00Z`;
    const prev = byHour.get(hourKey);
    if (!prev || t.tick_utc > prev.tick_utc) {
      byHour.set(hourKey, t);
    }
  }

  return Array.from(byHour.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, row]) => toPoint(row));
}
