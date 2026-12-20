import { clientIp } from '@/lib/auth-store';
import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { consumeDemoAiDailyCap, consumeDemoPdfAiLimit, consumeTenantVerifyLimit } from '@/lib/polaris/durable-limits';
import { getPolarisRuntime, runtimeForTenant } from '@/lib/polaris/runtime';
import { storeForAuth } from '@/lib/polaris/request-store';
import { isDemoFixtureVerifyRequest, verifyInvoice } from '@/lib/polaris/verify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_BODY = 15_000_000;

function json(body: unknown, status = 200, extra?: Record<string, string>): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...extra },
  });
}

export async function POST(request: Request) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return json({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) {
      return json({ error: 'file_too_large', message: 'Request payload is too large.' }, 413);
    }
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: 'invalid_json', message: 'The verify body must be JSON.' }, 400);
  }

  if (auth.mode === 'demo' && !isDemoFixtureVerifyRequest(body)) {
    const limit = await consumeDemoPdfAiLimit(clientIp(request));
    if (!limit.ok) {
      if (limit.unavailable) {
        return json({ error: 'rate_limit_unavailable', message: 'Rate limit store is temporarily unavailable.' }, 503);
      }
      return json(
        {
          error: 'rate_limited',
          message: 'Too many uploaded PDF verifications from this address. Try a sample scenario or wait a few minutes.',
        },
        429,
        { 'Retry-After': String(limit.retryAfterSec) },
      );
    }
    const daily = await consumeDemoAiDailyCap();
    if (!daily.ok) {
      if (daily.unavailable) {
        return json({ error: 'rate_limit_unavailable', message: 'Rate limit store is temporarily unavailable.' }, 503);
      }
      return json(
        {
          error: 'rate_limited',
          message: 'The public demo has reached its daily uploaded-PDF verification cap. Try a sample scenario.',
        },
        429,
        { 'Retry-After': String(daily.retryAfterSec) },
      );
    }
  }

  if (auth.mode === 'tenant') {
    const limit = await consumeTenantVerifyLimit(auth.tenantId);
    if (!limit.ok) {
      if (limit.unavailable) {
        return json({ error: 'rate_limit_unavailable', message: 'Rate limit store is temporarily unavailable.' }, 503);
      }
      return json(
        { error: 'rate_limited', message: 'Too many verification requests for this tenant. Try again later.' },
        429,
        { 'Retry-After': String(limit.retryAfterSec) },
      );
    }
  }

  const runtimeCtx = runtimeForTenant(auth.tenantId, getPolarisRuntime());
  if (!runtimeCtx) {
    return json({ error: 'signing_unconfigured', message: 'Receipt signing is not configured for this tenant.' }, 503);
  }
  const store = storeForAuth(auth, runtimeCtx);
  const outcome = await verifyInvoice({
    tenantId: auth.tenantId,
    storeScope: auth.storeScope,
    mode: auth.mode,
    body,
    runtime: runtimeCtx,
    store,
  });

  if (outcome.kind === 'rejected') {
    return json({ error: outcome.error, message: outcome.message }, outcome.status);
  }
  return json(outcome.receipt);
}
