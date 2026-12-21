import { metric } from '@vercel/functions';
import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { polarisJson } from '@/lib/polaris/http';
import { getPolarisRuntime } from '@/lib/polaris/runtime';
import { storeForAuth } from '@/lib/polaris/request-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: unknown, status = 200): Response {
  return polarisJson(body, status);
}

export async function POST(request: Request) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) return json({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json', message: 'The consume body must be JSON.' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof (body as { jti?: unknown }).jti !== 'string') {
    return json({ error: 'invalid_request', message: 'jti is required.' }, 400);
  }

  const jti = (body as { jti: string }).jti;
  const runtimeCtx = getPolarisRuntime();
  const store = storeForAuth(auth, runtimeCtx);
  let result: 'ok' | 'missing' | 'used' | 'expired' | 'not_pass';
  try {
    result = await store.consume(jti, runtimeCtx.now(), auth.storeScope);
  } catch {
    metric('polaris.receipt_consume', 1, { outcome: 'error', mode: auth.mode });
    return json({ error: 'store_unavailable', message: 'Receipt store is temporarily unavailable.' }, 503);
  }

  metric('polaris.receipt_consume', 1, { outcome: result, mode: auth.mode });
  switch (result) {
    case 'ok':
      return json({ jti, consumed: true });
    case 'used':
      return json({ error: 'jti_already_used', message: 'This receipt was already used.' }, 409);
    case 'expired':
      return json({ error: 'receipt_expired', message: 'This receipt has expired. Re-verify before paying.' }, 410);
    case 'not_pass':
      return json({ error: 'receipt_not_pass', message: 'Only PASS receipts can be consumed.' }, 409);
    case 'missing':
      return json({ error: 'unknown_jti', message: 'Receipt was not found.' }, 404);
    default: {
      const neverResult: never = result;
      return neverResult;
    }
  }
}
