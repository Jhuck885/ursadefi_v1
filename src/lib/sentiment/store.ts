import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  FIXED_WEIGHTS,
  METHOD_VERSION,
  type EtfDailyRow,
  type GoogleTrendsSnapshot,
  type PillarKey,
  type PillarReading,
  type SentimentApiResponse,
  type SentimentRange,
  type SentimentTickRow,
  type XHourlyBucket,
} from './types';
import { downsampleTicks } from './scoring';

let cachedClient: SupabaseClient | null = null;

/**
 * Resolves the server Supabase admin client.
 * Matches ursadefi_v1 (SUPABASE_SECRET_KEY) and accepts SUPABASE_SERVICE_ROLE_KEY if configured.
 */
export function getSentimentAdminClient(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) {
    throw new Error('[sentiment-store] SUPABASE_URL or SUPABASE_SECRET_KEY is not set');
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return cachedClient;
}

/** Public read-only client for GET /api/btc-sentiment (uses anon key or server secret key). */
function getReadClient(): SupabaseClient | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function logFetchStatus(entries: {
  source: string;
  ok: boolean;
  httpStatus: number | null;
  message?: string;
}[]): Promise<void> {
  if (entries.length === 0) return;
  const db = getSentimentAdminClient();
  await db.from('btc_sentiment_fetch_log').insert(
    entries.map((e) => ({
      source: e.source,
      ok: e.ok,
      http_status: e.httpStatus,
      message: e.message ?? null,
    })),
  );
}

/** Persists a sanitised Google Trends snapshot (no secrets) in server-only fetch log. */
export async function saveGoogleTrendsSnapshot(snapshot: GoogleTrendsSnapshot): Promise<void> {
  await logFetchStatus([
    {
      source: 'google_trends_snapshot',
      ok: true,
      httpStatus: 200,
      message: JSON.stringify(snapshot),
    },
  ]);
}

/** Resolves newest cached Google Trends snapshot across fetch log and previous tick metadata. */
export async function getLatestGoogleTrendsSnapshot(
  prevTick?: SentimentTickRow | null,
): Promise<GoogleTrendsSnapshot | null> {
  const fromPrev =
    ((prevTick?.x_pillar?.extra as { google_trends?: GoogleTrendsSnapshot } | undefined)?.google_trends ??
      null);

  let fromLog: GoogleTrendsSnapshot | null = null;
  try {
    const db = getSentimentAdminClient();
    const { data } = await db
      .from('btc_sentiment_fetch_log')
      .select('message')
      .eq('source', 'google_trends_snapshot')
      .eq('ok', true)
      .order('at_utc', { ascending: false })
      .limit(1)
      .maybeSingle();

    const msg = (data as { message?: string | null } | null)?.message;
    if (msg) {
      const parsed = JSON.parse(msg) as GoogleTrendsSnapshot;
      if (parsed && typeof parsed.score === 'number' && Number.isFinite(parsed.score)) {
        fromLog = parsed;
      }
    }
  } catch {
    fromLog = null;
  }

  if (fromLog && fromPrev) {
    const logMs = Date.parse(fromLog.fetched_utc);
    const prevMs = Date.parse(fromPrev.fetched_utc);
    return Number.isFinite(prevMs) && (!Number.isFinite(logMs) || prevMs > logMs) ? fromPrev : fromLog;
  }
  return fromLog ?? fromPrev;
}

export async function getLatestStoredTick(): Promise<SentimentTickRow | null> {
  const db = getSentimentAdminClient();
  const { data } = await db
    .from('btc_sentiment_ticks')
    .select('*')
    .order('tick_utc', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as SentimentTickRow | null) ?? null;
}

export async function upsertTickRow(row: SentimentTickRow): Promise<void> {
  const db = getSentimentAdminClient();
  const { error } = await db
    .from('btc_sentiment_ticks')
    .upsert(row, { onConflict: 'tick_utc,method_version' });
  if (error) throw new Error(`[sentiment-store] tick upsert failed: ${error.message}`);
}

export async function upsertXHourlyBuckets(buckets: XHourlyBucket[]): Promise<number> {
  if (buckets.length === 0) return 0;
  const db = getSentimentAdminClient();
  const { error } = await db
    .from('btc_sentiment_x_hourly')
    .upsert(
      buckets.map((b) => ({
        hour_utc: b.hour_utc,
        greed_count: b.greed_count,
        fear_count: b.fear_count,
        grok_btc_total: b.grok_btc_total ?? null,
        query_version: b.query_version ?? 'x-intent-v1',
        source: b.source ?? 'saylor_push',
        ingested_utc: new Date().toISOString(),
      })),
      { onConflict: 'hour_utc' },
    );
  if (error) throw new Error(`[sentiment-store] x_hourly upsert failed: ${error.message}`);
  return buckets.length;
}

export async function getRecentXHourlyBuckets(hours = 28): Promise<XHourlyBucket[]> {
  const db = getSentimentAdminClient();
  const since = new Date(Date.now() - hours * 3600_000).toISOString();
  const { data } = await db
    .from('btc_sentiment_x_hourly')
    .select('hour_utc, greed_count, fear_count, grok_btc_total, query_version, source')
    .gte('hour_utc', since)
    .order('hour_utc', { ascending: true });
  return (data as XHourlyBucket[] | null) ?? [];
}

export async function upsertDailyRows(rows: {
  day_utc: string;
  farside_total_m?: number | null;
  farside_complete?: boolean;
  sofr_pct?: number | null;
  altme_fng?: number | null;
  btc_close_utc?: number | null;
}[]): Promise<void> {
  if (rows.length === 0) return;
  const db = getSentimentAdminClient();
  const now = new Date().toISOString();
  const { error } = await db.from('btc_sentiment_daily').upsert(
    rows.map((r) => ({ ...r, updated_utc: now })),
    { onConflict: 'day_utc' },
  );
  if (error) throw new Error(`[sentiment-store] daily upsert failed: ${error.message}`);
}

export async function getDailyHistory(limit = 90): Promise<{
  etfRows: EtfDailyRow[];
  trailing60F5: number[];
  latestSofr: number | null;
}> {
  const db = getSentimentAdminClient();
  const { data } = await db
    .from('btc_sentiment_daily')
    .select('day_utc, farside_total_m, farside_complete, sofr_pct')
    .order('day_utc', { ascending: false })
    .limit(limit);

  const desc = (data ?? []) as {
    day_utc: string;
    farside_total_m: number | null;
    farside_complete: boolean;
    sofr_pct: number | null;
  }[];

  const latestSofr = desc.find((r) => r.sofr_pct !== null)?.sofr_pct ?? null;
  const completed = desc
    .filter((r) => r.farside_complete && r.farside_total_m !== null)
    .map((r) => ({ day_utc: r.day_utc, total_m: Number(r.farside_total_m) }))
    .sort((a, b) => a.day_utc.localeCompare(b.day_utc));

  const trailing60F5: number[] = [];
  for (let i = 4; i < completed.length; i += 1) {
    const sum5 =
      completed[i - 4].total_m +
      completed[i - 3].total_m +
      completed[i - 2].total_m +
      completed[i - 1].total_m +
      completed[i].total_m;
    trailing60F5.push(sum5);
  }

  return {
    etfRows: completed,
    trailing60F5: trailing60F5.slice(-60),
    latestSofr: latestSofr !== null ? Number(latestSofr) : null,
  };
}

/** Reuse last good value as `stale` if a pillar fails at fetch time. */
export function staleFromPrevious(
  key: PillarKey,
  prev: SentimentTickRow | null,
  nowUtc: Date,
  reason: string,
): PillarReading {
  const prevPillar = prev?.[`${key}_pillar` as const] as PillarReading | undefined;
  const fetchedIso = nowUtc.toISOString();
  if (prevPillar && prevPillar.score !== null && Number.isFinite(prevPillar.score)) {
    return {
      ...prevPillar,
      status: 'stale',
      fetched_utc: fetchedIso,
      note: `${reason} — carrying last good value (${prevPillar.score})`,
    };
  }
  return {
    score: null,
    status: 'dropped',
    source_url: prevPillar?.source_url ?? '',
    source_time_utc: prevPillar?.source_time_utc ?? null,
    fetched_utc: fetchedIso,
    n_or_liquidity: null,
    note: reason,
  };
}

/** Checks if composite has been unavailable for > 2 hours and triggers OPS_ALERT_WEBHOOK once. */
export async function maybeSendOpsAlert(nowUtc: Date): Promise<void> {
  const webhook = process.env.OPS_ALERT_WEBHOOK?.trim();
  if (!webhook) return;

  const db = getSentimentAdminClient();
  const twoHoursAgo = new Date(nowUtc.getTime() - 2 * 3600_000).toISOString();
  const { data: recentTicks } = await db
    .from('btc_sentiment_ticks')
    .select('tick_utc, composite_status')
    .gte('tick_utc', twoHoursAgo)
    .order('tick_utc', { ascending: false });

  if (!recentTicks || recentTicks.length < 4) return;
  const allUnavailable = recentTicks.every((t: { composite_status: string }) => t.composite_status === 'unavailable');
  if (!allUnavailable) return;

  // Avoid duplicate alerts within 2 hours
  const { data: priorAlert } = await db
    .from('btc_sentiment_fetch_log')
    .select('id')
    .eq('source', 'ops_alert_webhook')
    .gte('at_utc', twoHoursAgo)
    .limit(1);

  if (priorAlert && priorAlert.length > 0) return;

  let ok = false;
  let status: number | null = null;
  try {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: 'ursadefi-btc-sentiment',
        level: 'warning',
        message: 'BTC Sentiment composite has been unavailable for more than 2 hours.',
        at_utc: nowUtc.toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
    });
    ok = res.ok;
    status = res.status;
  } catch {
    ok = false;
  }
  await logFetchStatus([
    { source: 'ops_alert_webhook', ok, httpStatus: status, message: 'composite unavailable >2h alert' },
  ]);
}

/** Public read-only query backing GET /api/btc-sentiment and SSR shell. Never calls third-party APIs. */
export async function querySentimentDashboard(range: SentimentRange = '7d'): Promise<SentimentApiResponse> {
  const empty: SentimentApiResponse = {
    range,
    latest: null,
    lastGoodComposite: null,
    series: [],
    altmeDaily: [],
    historyDays: 0,
    meta: {
      method_version: METHOD_VERSION,
      weights: { ...FIXED_WEIGHTS },
      last_updated_utc: null,
      kalshi_weight: 0,
    },
  };

  const db = getReadClient();
  if (!db) return empty;

  const nowMs = Date.now();
  const sinceIso =
    range === 'intraday'
      ? new Date(nowMs - 24 * 3600_000).toISOString()
      : range === '7d'
        ? new Date(nowMs - 7 * 86400_000).toISOString()
        : range === '30d'
          ? new Date(nowMs - 30 * 86400_000).toISOString()
          : '2026-01-01T00:00:00Z';

  const [{ data: ticks, error: tickErr }, { data: latestArr }, { data: lastGoodArr }, { data: altDaily }, { data: earliestArr }] =
    await Promise.all([
      db
        .from('btc_sentiment_ticks')
        .select('*')
        .gte('tick_utc', sinceIso)
        .order('tick_utc', { ascending: true })
        .limit(2000),
      db
        .from('btc_sentiment_ticks')
        .select('*')
        .order('tick_utc', { ascending: false })
        .limit(1),
      db
        .from('btc_sentiment_ticks')
        .select('tick_utc, composite')
        .not('composite', 'is', null)
        .order('tick_utc', { ascending: false })
        .limit(1),
      db
        .from('btc_sentiment_daily')
        .select('day_utc, altme_fng')
        .not('altme_fng', 'is', null)
        .gte('day_utc', sinceIso.slice(0, 10))
        .order('day_utc', { ascending: true })
        .limit(365),
      db
        .from('btc_sentiment_ticks')
        .select('tick_utc')
        .not('composite', 'is', null)
        .order('tick_utc', { ascending: true })
        .limit(1),
    ]);

  if (tickErr) return empty;

  const latest = ((latestArr?.[0] as SentimentTickRow | undefined) ?? null);
  const lastGoodRow = lastGoodArr?.[0] as { tick_utc: string; composite: number } | undefined;
  const earliestRow = earliestArr?.[0] as { tick_utc: string } | undefined;
  const historyDays = earliestRow
    ? Math.max(1, Math.floor((nowMs - new Date(earliestRow.tick_utc).getTime()) / 86400_000))
    : 0;

  return {
    range,
    latest,
    lastGoodComposite:
      lastGoodRow && lastGoodRow.composite !== null
        ? { score: Number(lastGoodRow.composite), tick_utc: lastGoodRow.tick_utc }
        : null,
    series: downsampleTicks((ticks as SentimentTickRow[] | null) ?? [], range),
    altmeDaily: ((altDaily ?? []) as { day_utc: string; altme_fng: number }[]).map((r) => ({
      day_utc: r.day_utc,
      altme_fng: Number(r.altme_fng),
    })),
    historyDays,
    meta: {
      method_version: latest?.method_version ?? METHOD_VERSION,
      weights: { ...FIXED_WEIGHTS },
      last_updated_utc: latest?.computed_utc ?? latest?.tick_utc ?? null,
      kalshi_weight: 0,
    },
  };
}
