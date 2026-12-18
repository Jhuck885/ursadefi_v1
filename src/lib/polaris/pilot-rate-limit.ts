import { createSlidingRateLimiter } from './rate-limit';

export const PILOT_RATE_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 };
const limiter = createSlidingRateLimiter(PILOT_RATE_LIMIT);

export function resetPilotRateLimit(): void {
  limiter.reset();
}

export function consumePilotRateLimit(
  ip: string,
  now = Date.now(),
): { ok: true } | { ok: false; retryAfterSec: number } {
  return limiter.consume(ip, now);
}
