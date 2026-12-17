import { NextResponse } from 'next/server';
import { AuthStoreUnavailable, clientIp, consumeAttempt, type RateLimit } from '@/lib/auth-store';
import { verifyIngestSecret } from '@/lib/sentiment/auth';
import { floorToHourUtc } from '@/lib/sentiment/scoring';
import { logFetchStatus, upsertXHourlyBuckets } from '@/lib/sentiment/store';
import type { XHourlyBucket } from '@/lib/sentiment/types';

export const dynamic = 'force-dynamic';

const INGEST_LIMIT: RateLimit = { max: 30, windowSec: 10 * 60, lockoutSec: 10 * 60 };

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const gate = await consumeAttempt(`ingest-x:${ip}`, INGEST_LIMIT);
    if (!gate.ok) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': String(gate.retryAfterSec) } },
      );
    }
  } catch (err) {
    if (err instanceof AuthStoreUnavailable) {
      return NextResponse.json({ error: 'Rate limit store unavailable' }, { status: 503 });
    }
  }

  const auth = verifyIngestSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: {
    query_version?: unknown;
    source?: unknown;
    buckets?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const queryVersion = typeof body.query_version === 'string' ? body.query_version.trim() : '';
  const source = typeof body.source === 'string' ? body.source.trim() : '';
  if (!queryVersion || !source || !Array.isArray(body.buckets) || body.buckets.length === 0) {
    return NextResponse.json(
      { error: 'query_version, source, and non-empty buckets array are required' },
      { status: 400 },
    );
  }
  if (body.buckets.length > 200) {
    return NextResponse.json({ error: 'Maximum 200 buckets per request' }, { status: 400 });
  }

  const maxAllowedHourMs = floorToHourUtc(new Date()).getTime();
  const normalized: XHourlyBucket[] = [];

  for (const item of body.buckets) {
    if (!item || typeof item !== 'object') {
      return NextResponse.json({ error: 'Invalid bucket entry' }, { status: 400 });
    }
    const rec = item as Record<string, unknown>;
    const rawHour = typeof rec.hour_utc === 'string' ? rec.hour_utc : '';
    const parsedMs = Date.parse(rawHour);
    if (!Number.isFinite(parsedMs)) {
      return NextResponse.json({ error: `Invalid hour_utc: ${rawHour}` }, { status: 400 });
    }
    const flooredMs = Math.floor(parsedMs / 3600_000) * 3600_000;
    if (flooredMs > maxAllowedHourMs) {
      return NextResponse.json({ error: `Future hour_utc rejected: ${rawHour}` }, { status: 400 });
    }
    const greed = Number(rec.greed_count);
    const fear = Number(rec.fear_count);
    const grok = rec.grok_btc_total !== undefined && rec.grok_btc_total !== null ? Number(rec.grok_btc_total) : null;
    if (!Number.isInteger(greed) || greed < 0 || !Number.isInteger(fear) || fear < 0) {
      return NextResponse.json({ error: 'greed_count and fear_count must be non-negative integers' }, { status: 400 });
    }
    if (grok !== null && (!Number.isInteger(grok) || grok < 0)) {
      return NextResponse.json({ error: 'grok_btc_total must be a non-negative integer when present' }, { status: 400 });
    }

    normalized.push({
      hour_utc: new Date(flooredMs).toISOString(),
      greed_count: greed,
      fear_count: fear,
      grok_btc_total: grok,
      query_version: queryVersion,
      source,
    });
  }

  try {
    const written = await upsertXHourlyBuckets(normalized);
    await logFetchStatus([
      { source: `ingest_x:${source}`, ok: true, httpStatus: 200, message: `ingested ${written} buckets (${queryVersion})` },
    ]).catch(() => {});
    return NextResponse.json({ ok: true, written, query_version: queryVersion, source });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'X ingest failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
