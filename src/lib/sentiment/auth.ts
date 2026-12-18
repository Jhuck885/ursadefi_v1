import 'server-only';
import { createHash, timingSafeEqual } from 'node:crypto';

/** Constant-time string comparison using fixed-length SHA-256 digests (prevents length leaks). */
export function safeSecretEqual(supplied: string | null | undefined, expected: string | null | undefined): boolean {
  if (!supplied || !expected) return false;
  const a = createHash('sha256').update(supplied).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export function verifyCronBearer(request: Request): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return { ok: false, status: 503, error: 'CRON_SECRET not configured' };
  }
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!safeSecretEqual(token, secret)) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  return { ok: true };
}

export function verifyIngestSecret(request: Request): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = process.env.SENTIMENT_INGEST_SECRET?.trim();
  if (!secret) {
    return { ok: false, status: 503, error: 'SENTIMENT_INGEST_SECRET not configured' };
  }
  const supplied = request.headers.get('x-sentiment-ingest-secret')?.trim();
  if (!safeSecretEqual(supplied, secret)) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  return { ok: true };
}
