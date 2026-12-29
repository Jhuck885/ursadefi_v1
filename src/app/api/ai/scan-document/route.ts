import { NextResponse } from 'next/server';
import {
  ALLOWED_SCAN_MIME_TYPES,
  scanExpenseDocument,
  scanInvoiceDocument,
} from '@/lib/ai/document-scanner';
import { clientIp } from '@/lib/auth-store';
import { isGeminiConfigured } from '@/lib/gemini';
import { createSlidingRateLimiter } from '@/lib/polaris/rate-limit';
import { assertSameOrigin } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_SCAN_BODY_BYTES = 8_000_000;
const scanLimiter = createSlidingRateLimiter({ max: 10, windowMs: 15 * 60 * 1000 });

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
  } catch (err) {
    const status = (err as { status?: number })?.status ?? 403;
    return NextResponse.json({ error: 'Forbidden origin' }, { status });
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error: 'gemini_not_configured',
        message: 'Set GEMINI_API_KEY (free Google AI Studio key) to enable receipt & invoice scanning.',
      },
      { status: 503 },
    );
  }

  const limit = scanLimiter.consume(`scan:${clientIp(request)}`);
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'rate_limited', message: 'Too many document scans. Try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    );
  }

  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_SCAN_BODY_BYTES) {
    return NextResponse.json({ error: 'Document exceeds the 6 MB upload limit.' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const mode = body.mode;
  const mediaType = body.media_type;
  const contentBase64 = body.content_base64;

  if (mode !== 'expense' && mode !== 'invoice') {
    return NextResponse.json({ error: 'mode must be expense or invoice.' }, { status: 400 });
  }
  if (typeof mediaType !== 'string' || !ALLOWED_SCAN_MIME_TYPES.has(mediaType)) {
    return NextResponse.json(
      { error: 'Supported types: PNG, JPEG, WebP, or PDF.' },
      { status: 400 },
    );
  }
  if (typeof contentBase64 !== 'string' || contentBase64.length < 16) {
    return NextResponse.json({ error: 'content_base64 is required.' }, { status: 400 });
  }

  try {
    const extracted =
      mode === 'expense'
        ? await scanExpenseDocument({ mediaType, contentBase64 })
        : await scanInvoiceDocument({ mediaType, contentBase64 });

    return NextResponse.json({ ok: true, mode, extracted }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Document scan failed.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
