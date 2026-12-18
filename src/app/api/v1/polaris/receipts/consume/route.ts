import { demoScopeFromHeaders, tenantFromAuthorization } from '@/lib/polaris/auth';
import { getPolarisRuntime } from '@/lib/polaris/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const tenantId = tenantFromAuthorization(request.headers.get('authorization'));
  if (!tenantId) return json({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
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
  const runtime = getPolarisRuntime();
  const storeScope = demoScopeFromHeaders(tenantId, request.headers);
  const result = runtime.store.consume(jti, runtime.now(), storeScope);
  if (result === 'ok') return json({ jti, consumed: true });
  if (result === 'used') return json({ error: 'jti_already_used', message: 'This receipt was already used.' }, 409);
  if (result === 'expired') {
    return json({ error: 'receipt_expired', message: 'This receipt has expired. Re-verify before paying.' }, 410);
  }
  return json({ error: 'unknown_jti', message: 'Receipt was not found.' }, 404);
}
