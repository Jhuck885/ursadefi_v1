import { clientIp } from '@/lib/auth-store';
import { MissingEnvError } from '@/lib/env.server';
import { consumeLeadRateLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { validateLeadRequest } from '@/lib/polaris/lead-request';
import {
  demoSessionScopeFromHeader,
  LeadStoreUnavailable,
  lookupSessionReceipt,
  saveLead,
} from '@/lib/polaris/lead-store';
import { assertSameOrigin, OriginError } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY = 4096;
const SOURCE_PATH = '/products/polaris-one' as const;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

function json(body: unknown, status: number, extra?: Record<string, string>): Response {
  return polarisJson(body, status, extra);
}

function userAgent(request: Request): string | null {
  const raw = request.headers.get('user-agent');
  if (!raw) return null;
  const clean = raw.replace(CONTROL_CHARS, '').trim();
  return clean ? clean.slice(0, 256) : null;
}

function contentLengthTooLarge(request: Request): boolean {
  const raw = request.headers.get('content-length');
  if (!raw) return false;
  const length = Number(raw);
  return Number.isFinite(length) && length > MAX_BODY;
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
  } catch (error) {
    if (error instanceof OriginError) return json({ error: 'Forbidden' }, 403);
    if (error instanceof MissingEnvError) return json({ error: 'Lead capture is temporarily unavailable.' }, 503);
    return json({ error: 'Lead capture is temporarily unavailable.' }, 503);
  }

  const limit = await consumeLeadRateLimit(clientIp(request));
  if (!limit.ok) {
    if (limit.unavailable) {
      return json({ error: 'Lead capture is temporarily unavailable.' }, 503);
    }
    return json({ error: 'Too many requests. Try again later.' }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }

  if (contentLengthTooLarge(request)) {
    return json({ error: 'Request is too large.' }, 413);
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'Request is too large.' }, 413);
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: 'The request body must be JSON.' }, 400);
  }

  const checked = validateLeadRequest(body);
  switch (checked.kind) {
    case 'honeypot':
      return json({ ok: true }, 200);
    case 'invalid':
      return json({ error: checked.error, fields: checked.fields }, 422);
    case 'valid':
      break;
    default: {
      const neverKind: never = checked;
      return neverKind;
    }
  }

  try {
    const sessionScope = demoSessionScopeFromHeader(request.headers.get('x-polaris-demo-session'));
    const attached = await lookupSessionReceipt(checked.value.receipt_jti, sessionScope);
    await saveLead({
      work_email: checked.value.work_email,
      email_domain: checked.value.email_domain,
      receipt_jti: attached.receipt_jti,
      verdict: attached.verdict,
      source: checked.value.source,
      source_path: SOURCE_PATH,
      user_agent: userAgent(request),
    });
  } catch (error) {
    if (error instanceof LeadStoreUnavailable) {
      return json({ error: 'Lead capture is temporarily unavailable.' }, 503);
    }
    const name = error instanceof Error ? error.name : 'Error';
    console.error(`[polaris/leads] save failed: ${name}`);
    return json({ error: 'Lead capture is temporarily unavailable.' }, 503);
  }

  return json({ ok: true }, 200);
}
