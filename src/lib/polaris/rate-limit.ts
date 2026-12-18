/**
 * Bounded in-memory sliding-window IP limiter. Process-local per server instance.
 */
export type SlidingLimiter = {
  consume: (ip: string, now?: number) => { ok: true } | { ok: false; retryAfterSec: number };
  reset: () => void;
};

export function createSlidingRateLimiter(options: {
  max: number;
  windowMs: number;
  maxKeys?: number;
}): SlidingLimiter {
  const maxKeys = options.maxKeys ?? 2000;
  const buckets = new Map<string, number[]>();

  return {
    reset() {
      buckets.clear();
    },
    consume(ip: string, now = Date.now()) {
      const key = ip.slice(0, 128) || 'unknown';
      const windowStart = now - options.windowMs;
      const hits = (buckets.get(key) ?? []).filter((stamp) => stamp > windowStart);
      if (hits.length >= options.max) {
        buckets.set(key, hits);
        const retryAfterSec = Math.max(1, Math.ceil((hits[0] + options.windowMs - now) / 1000));
        return { ok: false, retryAfterSec };
      }
      hits.push(now);
      buckets.delete(key);
      buckets.set(key, hits);
      while (buckets.size > maxKeys) {
        const oldest = buckets.keys().next().value;
        if (oldest === undefined) break;
        buckets.delete(oldest);
      }
      return { ok: true };
    },
  };
}

export const PDF_AI_RATE_LIMIT = { max: 6, windowMs: 15 * 60 * 1000 };
const pdfAiLimiter = createSlidingRateLimiter(PDF_AI_RATE_LIMIT);

export function resetPdfAiRateLimit(): void {
  pdfAiLimiter.reset();
}

export function consumePdfAiRateLimit(ip: string, now = Date.now()) {
  return pdfAiLimiter.consume(ip, now);
}
