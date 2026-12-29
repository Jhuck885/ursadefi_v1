import { metric } from '@vercel/functions';
import { clientIp } from '@/lib/auth-store';
import { MissingEnvError } from '@/lib/env.server';
import { consumePilotDurableRateLimit } from '@/lib/polaris/durable-limits';
import { polarisJson } from '@/lib/polaris/http';
import { consumePilotRateLimit } from '@/lib/polaris/pilot-rate-limit';
import { validatePilotRequest } from '@/lib/polaris/pilot-request';
import { notifyPilotRequest, PilotStoreUnavailable, savePilotRequest } from '@/lib/polaris/pilot-store';
import { assertSameOrigin, OriginError } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY = 16_000;

function json(body: unknown, status: number, extra?: Record<string, string>): Response {
  return polarisJson(body, status, extra);
}

function sourcePath(request: Request): string | null {
  const ref = request.headers.get('referer');
  if (!ref) return null;
  try {
    const url = new URL(ref);
    const path = `${url.pathname}${url.search}`.replace(/[\r\n]+/g, '');
    if (!path.startsWith('/')) return null;
    return path.slice(0, 200);
  } catch {
    return null;
  }
}

function userAgent(request: Request): string | null {
  const raw = request.headers.get('user-agent');
  if (!raw) return null;
  const clean = raw.replace(/[\r\n]+/g, ' ').trim();
  return clean ? clean.slice(0, 300) : null;
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
  } catch (error) {
    if (error instanceof OriginError) return json({ error: 'Forbidden' }, 403);
    if (error instanceof MissingEnvError) return json({ error: 'Pilot requests are temporarily unavailable.' }, 503);
    return json({ error: 'Pilot requests are temporarily unavailable.' }, 503);
  }

  const ip = clientIp(request);
  const limit = consumePilotRateLimit(ip);
  if (!limit.ok) {
    return json(
      { error: 'Too many pilot requests. Try again later.' },
      429,
      { 'Retry-After': String(limit.retryAfterSec) },
    );
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'Request is too large.' }, 413);
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: 'The request body must be JSON.' }, 400);
  }

  const checked = validatePilotRequest(body);
  switch (checked.kind) {
    case 'honeypot':
      return json({ error: 'Request could not be accepted.' }, 400);
    case 'invalid':
      return json({ error: checked.error, fields: checked.fields }, 422);
    case 'valid':
      break;
    default: {
      const neverKind: never = checked;
      return neverKind;
    }
  }

  const durableLimit = await consumePilotDurableRateLimit(ip);
  if (!durableLimit.ok) {
    return json(
      {
        error: durableLimit.unavailable
          ? 'Pilot requests are temporarily unavailable.'
          : 'Too many pilot requests. Try again later.',
      },
      durableLimit.unavailable ? 503 : 429,
      { 'Retry-After': String(durableLimit.retryAfterSec) },
    );
  }

  let saved: { id: string };
  try {
    saved = await savePilotRequest({
      ...checked.value,
      source_path: sourcePath(request),
      user_agent: userAgent(request),
    });
  } catch (error) {
    if (error instanceof PilotStoreUnavailable) {
      metric('polaris.pilot_request', 1, { outcome: error.reason });
      const message =
        error.reason === 'unconfigured'
          ? 'Pilot request storage is not configured yet.'
          : 'Pilot request could not be saved.';
      return json({ error: message }, 503);
    }
    metric('polaris.pilot_request', 1, { outcome: 'error' });
    console.error('[polaris/pilot-requests] save failed');
    return json({ error: 'Pilot request could not be saved.' }, 503);
  }

  try {
    await notifyPilotRequest(checked.value, saved.id);
  } catch (error) {
    const name = error instanceof Error ? error.name : 'Error';
    console.error(`[polaris/pilot-requests] notify failed: ${name}`);
  }

  metric('polaris.pilot_request', 1, { outcome: 'saved' });
  return json({ ok: true, requestId: saved.id }, 201);
}
