import { NextResponse } from 'next/server';
import { verifyCronBearer } from '@/lib/sentiment/auth';
import { fetchXApiHourlyBuckets } from '@/lib/sentiment/fetchers';
import { floorToHourUtc } from '@/lib/sentiment/scoring';
import { logFetchStatus, upsertXHourlyBuckets } from '@/lib/sentiment/store';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = verifyCronBearer(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const bearer = process.env.X_BEARER_TOKEN?.trim();
  if (!bearer) {
    return NextResponse.json(
      { ok: false, skipped: true, reason: 'X_BEARER_TOKEN not configured; use POST /api/ingest/btc-sentiment-x' },
      { status: 503 },
    );
  }

  try {
    const endUtc = floorToHourUtc(new Date());
    // Backfill up to 24 completed hourly UTC buckets
    const startUtc = new Date(endUtc.getTime() - 24 * 3600_000);
    const buckets = await fetchXApiHourlyBuckets(bearer, startUtc, endUtc);
    const written = await upsertXHourlyBuckets(buckets);
    await logFetchStatus([
      { source: 'x_api_hourly', ok: true, httpStatus: 200, message: `wrote ${written} hourly buckets` },
    ]);
    return NextResponse.json({ ok: true, written, start_utc: startUtc.toISOString(), end_utc: endUtc.toISOString() });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'X cron failed';
    await logFetchStatus([{ source: 'x_api_hourly', ok: false, httpStatus: null, message }]).catch(() => {});
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
