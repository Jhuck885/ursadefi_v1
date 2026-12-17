import { NextResponse } from 'next/server';
import { AuthStoreUnavailable, clientIp, consumeAttempt, type RateLimit } from '@/lib/auth-store';
import { verifyIngestSecret } from '@/lib/sentiment/auth';
import { logFetchStatus, upsertDailyRows } from '@/lib/sentiment/store';

export const dynamic = 'force-dynamic';

const INGEST_LIMIT: RateLimit = { max: 30, windowSec: 10 * 60, lockoutSec: 10 * 60 };

/**
 * Fallback authenticated ETF daily-flow ingest endpoint in case Cloudflare blocks serverless Farside fetches.
 */
export async function POST(request: Request) {
  try {
    const gate = await consumeAttempt(`ingest-etf:${clientIp(request)}`, INGEST_LIMIT);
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

  let body: { rows?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!Array.isArray(body.rows) || body.rows.length === 0 || body.rows.length > 180) {
    return NextResponse.json({ error: 'rows must be a non-empty array (max 180)' }, { status: 400 });
  }

  const todayUtc = new Date().toISOString().slice(0, 10);
  const rows: { day_utc: string; farside_total_m: number; farside_complete: boolean }[] = [];

  for (const r of body.rows) {
    if (!r || typeof r !== 'object') {
      return NextResponse.json({ error: 'Invalid row object' }, { status: 400 });
    }
    const rec = r as Record<string, unknown>;
    const day = typeof rec.day_utc === 'string' ? rec.day_utc.trim() : '';
    const total = Number(rec.farside_total_m);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > todayUtc) {
      return NextResponse.json({ error: `Invalid or future day_utc: ${day}` }, { status: 400 });
    }
    if (!Number.isFinite(total)) {
      return NextResponse.json({ error: 'farside_total_m must be finite numeric USD M' }, { status: 400 });
    }
    rows.push({ day_utc: day, farside_total_m: Math.round(total * 10) / 10, farside_complete: true });
  }

  try {
    await upsertDailyRows(rows);
    await logFetchStatus([
      { source: 'ingest_etf', ok: true, httpStatus: 200, message: `ingested ${rows.length} daily ETF rows` },
    ]).catch(() => {});
    return NextResponse.json({ ok: true, written: rows.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ETF ingest failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
