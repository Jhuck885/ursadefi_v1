import { clientIp } from '@/lib/auth-store';
import { isGeminiConfigured } from '@/lib/gemini';
import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { consumeDemoAiDailyCap, consumeDemoPdfAiLimit, consumeTenantVerifyLimit } from '@/lib/polaris/durable-limits';
import { base64ToBytes } from '@/lib/polaris/fixtures';
import { evaluateInvoiceWithGeminiDecision } from '@/lib/polaris/gemini-decision';
import { polarisJson } from '@/lib/polaris/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_AUDIT_BODY = 10_000_000;

export async function POST(request: Request): Promise<Response> {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return polarisJson({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  if (!isGeminiConfigured()) {
    return polarisJson(
      {
        error: 'gemini_not_configured',
        message: 'Set GEMINI_API_KEY (Google AI Studio Free Tier) to enable Gemini Decision 2 audits.',
      },
      503,
    );
  }

  if (auth.mode === 'demo') {
    const limit = await consumeDemoPdfAiLimit(clientIp(request));
    if (!limit.ok) {
      if (limit.unavailable) return polarisJson({ error: 'rate_limit_unavailable' }, 503);
      return polarisJson({ error: 'rate_limited' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
    }
    const daily = await consumeDemoAiDailyCap();
    if (!daily.ok) {
      if (daily.unavailable) return polarisJson({ error: 'rate_limit_unavailable' }, 503);
      return polarisJson({ error: 'rate_limited' }, 429, { 'Retry-After': String(daily.retryAfterSec) });
    }
  } else {
    const limit = await consumeTenantVerifyLimit(auth.tenantId);
    if (!limit.ok) {
      if (limit.unavailable) return polarisJson({ error: 'rate_limit_unavailable' }, 503);
      return polarisJson({ error: 'rate_limited' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
    }
  }

  const text = await request.text();
  if (text.length > MAX_AUDIT_BODY) {
    return polarisJson({ error: 'file_too_large' }, 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return polarisJson({ error: 'invalid_json' }, 400);
  }

  const doc =
    body && typeof body === 'object' && 'document' in body && body.document && typeof body.document === 'object'
      ? (body.document as { media_type?: unknown; content_base64?: unknown })
      : null;
  if (!doc || doc.media_type !== 'application/pdf' || typeof doc.content_base64 !== 'string' || !doc.content_base64) {
    return polarisJson({ error: 'invalid_request', message: 'document.media_type must be application/pdf with content_base64.' }, 400);
  }

  const bytes = base64ToBytes(doc.content_base64);
  if (!bytes || bytes.length === 0) {
    return polarisJson({ error: 'invalid_request', message: 'Invalid base64 PDF payload.' }, 400);
  }

  const audit = await evaluateInvoiceWithGeminiDecision({ bytes });
  if (audit.error) {
    return polarisJson({ error: 'gemini_audit_failed', message: audit.error }, 502);
  }
  return polarisJson({ audit });
}
