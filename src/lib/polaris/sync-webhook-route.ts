import { polarisJson } from './http';
import { WEBHOOK_ID_RE } from './sync-body';

export function webhookNotFound(): Response {
  return polarisJson({ error: 'not_found' }, 404);
}

export function parseWebhookId(webhookId: string): string | null {
  return WEBHOOK_ID_RE.test(webhookId) ? webhookId : null;
}

export function limitResponse(limit: { ok: false; retryAfterSec: number; unavailable?: boolean }): Response {
  if (limit.unavailable) return polarisJson({ error: 'sync_unavailable' }, 503);
  return polarisJson({ error: 'rate_limited' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
}
