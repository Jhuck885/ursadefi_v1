import { demoScopeFromHeaders, tenantFromAuthorization } from '@/lib/polaris/auth';
import { getPolarisRuntime } from '@/lib/polaris/runtime';
import { verifyInvoice } from '@/lib/polaris/verify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const tenantId = tenantFromAuthorization(request.headers.get('authorization'));
  if (!tenantId) {
    return json({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_json', message: 'The verify body must be JSON.' }, 400);
  }
  const storeScope = demoScopeFromHeaders(tenantId, request.headers);
  const outcome = verifyInvoice({ tenantId, storeScope, body, runtime: getPolarisRuntime() });
  if (outcome.kind === 'rejected') {
    return json({ error: outcome.error, message: outcome.message }, outcome.status);
  }
  return json(outcome.receipt);
}
