/**
 * Process-local pilot-request limiter. It does not write to a database.
 * Each instance keeps its own window; that is enough to bound a single server process.
 */

export const PILOT_RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 };
const MAX_KEYS = 2000;

const buckets = new Map<string, number[]>();

export function resetPilotRateLimit(): void {
  buckets.clear();
}

export function consumePilotRateLimit(
  ip: string,
  now = Date.now(),
): { ok: true } | { ok: false; retryAfterSec: number } {
  const key = ip.slice(0, 128) || 'unknown';
  const windowStart = now - PILOT_RATE_LIMIT.windowMs;
  const hits = (buckets.get(key) ?? []).filter((stamp) => stamp > windowStart);
  if (hits.length >= PILOT_RATE_LIMIT.max) {
    buckets.set(key, hits);
    const retryAfterSec = Math.max(1, Math.ceil((hits[0] + PILOT_RATE_LIMIT.windowMs - now) / 1000));
    return { ok: false, retryAfterSec };
  }
  hits.push(now);
  buckets.delete(key);
  buckets.set(key, hits);
  while (buckets.size > MAX_KEYS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
  return { ok: true };
}
