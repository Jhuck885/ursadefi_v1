import { NextResponse } from 'next/server';
import { verifyCronBearer } from '@/lib/sentiment/auth';
import { fetchSerpApiGoogleTrends } from '@/lib/sentiment/fetchers';
import { logFetchStatus, saveGoogleTrendsSnapshot } from '@/lib/sentiment/store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = verifyCronBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const apiKey = process.env.SERPAPI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        reason: 'SERPAPI_API_KEY not configured; use POST /api/ingest/btc-sentiment-trends',
      },
      { status: 503 },
    );
  }

  const nowUtc = new Date();
  const res = await fetchSerpApiGoogleTrends(apiKey, nowUtc);
  await logFetchStatus([
    { source: res.source, ok: res.ok, httpStatus: res.httpStatus, message: res.error },
  ]).catch(() => {});

  if (!res.ok || !res.data) {
    return NextResponse.json(
      { error: res.error ?? 'Google Trends fetch failed' },
      { status: 500 },
    );
  }

  await saveGoogleTrendsSnapshot(res.data);
  return NextResponse.json({
    ok: true,
    score: res.data.score,
    fetched_utc: res.data.fetched_utc,
    latest_point_utc: res.data.latest_point_utc,
    points: res.data.points,
    terms: res.data.terms,
  });
}
