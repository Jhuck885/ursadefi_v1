import { NextResponse } from 'next/server';
import { AuthStoreUnavailable, clientIp, consumeAttempt, type RateLimit } from '@/lib/auth-store';
import { verifyIngestSecret } from '@/lib/sentiment/auth';
import {
  clamp0100,
  parseSerpApiGoogleTrends,
  parseSerpApiGoogleTrends7dPair,
  roundTo,
  type SerpApiGoogleTrendsResponse,
} from '@/lib/sentiment/scoring';
import { saveGoogleTrendsSnapshot } from '@/lib/sentiment/store';
import type { GoogleTrendsSnapshot, GoogleTrendTermStat } from '@/lib/sentiment/types';
import {
  GOOGLE_TRENDS_KEYWORDS_V1,
  GOOGLE_TRENDS_VERSION,
} from '@/lib/sentiment/x-queries.v1';

export const dynamic = 'force-dynamic';

const INGEST_LIMIT: RateLimit = { max: 30, windowSec: 10 * 60, lockoutSec: 10 * 60 };

export async function POST(request: Request) {
  try {
    const ip = clientIp(request);
    const gate = await consumeAttempt(`ingest-trends:${ip}`, INGEST_LIMIT);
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const nowUtc = new Date();
  const source =
    typeof body.source === 'string' && body.source.trim()
      ? body.source.trim().slice(0, 64)
      : 'trends_push';
  const queryVersion =
    typeof body.query_version === 'string' && body.query_version.trim()
      ? body.query_version.trim().slice(0, 64)
      : GOOGLE_TRENDS_VERSION;

  let snapshot: GoogleTrendsSnapshot | null = null;

  // Accept paired 7d SerpApi payloads directly
  if (
    body.bull_interest_over_time &&
    typeof body.bull_interest_over_time === 'object' &&
    body.bear_interest_over_time &&
    typeof body.bear_interest_over_time === 'object'
  ) {
    snapshot = parseSerpApiGoogleTrends7dPair(
      { interest_over_time: body.bull_interest_over_time } as unknown as SerpApiGoogleTrendsResponse,
      { interest_over_time: body.bear_interest_over_time } as unknown as SerpApiGoogleTrendsResponse,
      GOOGLE_TRENDS_KEYWORDS_V1,
      nowUtc,
      source,
      'https://trends.google.com/',
    );
    if (!snapshot) {
      return NextResponse.json(
        { error: 'No valid 7d timeline points found in bull/bear interest_over_time' },
        { status: 400 },
      );
    }
    snapshot = { ...snapshot, query_version: queryVersion };
  } else if (body.interest_over_time && typeof body.interest_over_time === 'object') {
    snapshot = parseSerpApiGoogleTrends(
      body as unknown as SerpApiGoogleTrendsResponse,
      GOOGLE_TRENDS_KEYWORDS_V1,
      nowUtc,
      source,
      'https://trends.google.com/',
    );
    if (!snapshot) {
      return NextResponse.json(
        { error: 'No valid timeline points found in interest_over_time' },
        { status: 400 },
      );
    }
    snapshot = { ...snapshot, query_version: queryVersion };
  } else {
    // Accept simplified numeric payload: { score } or { terms: [...] } / { greed_sum, fear_sum }
    const rawTerms = Array.isArray(body.terms) ? body.terms : [];
    const terms: GoogleTrendTermStat[] = [];
    for (const t of rawTerms.slice(0, 10)) {
      if (!t || typeof t !== 'object') continue;
      const rec = t as Record<string, unknown>;
      const term = typeof rec.term === 'string' ? rec.term.trim() : '';
      const role = rec.role === 'greed' || rec.role === 'fear' ? rec.role : null;
      const sum = Number(rec.sum);
      if (!term || !role || !Number.isFinite(sum) || sum < 0) {
        return NextResponse.json({ error: 'Invalid term entry in terms array' }, { status: 400 });
      }
      terms.push({ term, role, sum: roundTo(sum, 2) });
    }

    let greedSum =
      body.greed_sum !== undefined && body.greed_sum !== null ? Number(body.greed_sum) : NaN;
    let fearSum =
      body.fear_sum !== undefined && body.fear_sum !== null ? Number(body.fear_sum) : NaN;
    if ((!Number.isFinite(greedSum) || !Number.isFinite(fearSum)) && terms.length > 0) {
      greedSum = terms.filter((t) => t.role === 'greed').reduce((a, b) => a + b.sum, 0);
      fearSum = terms.filter((t) => t.role === 'fear').reduce((a, b) => a + b.sum, 0);
    }

    let score = body.score !== undefined && body.score !== null ? Number(body.score) : NaN;
    if (!Number.isFinite(score) && Number.isFinite(greedSum) && Number.isFinite(fearSum) && greedSum + fearSum > 0) {
      score = (100 * greedSum) / (greedSum + fearSum);
    }

    if (!Number.isFinite(score) || score < 0 || score > 100) {
      return NextResponse.json(
        { error: 'score (0..100) or valid greed_sum/fear_sum or interest_over_time is required' },
        { status: 400 },
      );
    }

    const points =
      body.points !== undefined && body.points !== null ? Number(body.points) : 24;
    if (!Number.isInteger(points) || points <= 0 || points > 1000) {
      return NextResponse.json({ error: 'points must be a positive integer <= 1000' }, { status: 400 });
    }

    const rawLatest = typeof body.latest_point_utc === 'string' ? body.latest_point_utc : '';
    const latestMs = rawLatest ? Date.parse(rawLatest) : nowUtc.getTime();
    if (!Number.isFinite(latestMs) || latestMs > nowUtc.getTime() + 15 * 60_000) {
      return NextResponse.json({ error: 'Invalid or future latest_point_utc' }, { status: 400 });
    }

    snapshot = {
      score: roundTo(clamp0100(score), 2),
      greed_sum: Number.isFinite(greedSum) && greedSum >= 0 ? roundTo(greedSum, 2) : roundTo(score, 2),
      fear_sum: Number.isFinite(fearSum) && fearSum >= 0 ? roundTo(fearSum, 2) : roundTo(100 - score, 2),
      points,
      latest_point_utc: new Date(latestMs).toISOString(),
      fetched_utc: nowUtc.toISOString(),
      query_version: queryVersion,
      source,
      source_url: 'https://trends.google.com/',
      terms,
    };
  }

  try {
    await saveGoogleTrendsSnapshot(snapshot);
    return NextResponse.json({ ok: true, snapshot });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Google Trends ingest failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
