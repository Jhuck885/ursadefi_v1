import { clientIp } from '@/lib/auth-store';
import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { consumePdfAiRateLimit } from '@/lib/polaris/rate-limit';
import { getPolarisRuntime } from '@/lib/polaris/runtime';
import { asAsyncStore, createPostgresStore } from '@/lib/polaris/store';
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
    const limit = consumePdfAiRateLimit(clientIp(request));
    if (!limit.ok) {
      return json(
        {
          error: 'rate_limited',
          message: 'Too many uploaded PDF verifications from this address. Try a sample scenario or wait a few minutes.',
        },
        429,
        { 'Retry-After': String(limit.retryAfterSec) },
      );
    }
  }

  const runtimeCtx = getPolarisRuntime();
  const store = auth.mode === 'tenant' ? createPostgresStore() : asAsyncStore(runtimeCtx.store);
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
