import { authenticatePolarisRequest } from '@/lib/polaris/auth';
import { getPolarisRuntime } from '@/lib/polaris/runtime';
import { asAsyncStore, createPostgresStore, type Usage } from '@/lib/polaris/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ policyId: string }> };

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request, context: Ctx) {
  const auth = await authenticatePolarisRequest(request.headers.get('authorization'), request.headers);
  if (!auth) {
    return json({ error: 'unauthorized', message: 'A Polaris One API key is required.' }, 401);
  }

  const { policyId } = await context.params;
  const runtimeCtx = getPolarisRuntime();
  const policy = await runtimeCtx.policyLoader(auth.tenantId, policyId);
  if (!policy) {
    return json({ error: 'unknown_policy', message: 'Policy ID was not found for this tenant.' }, 404);
  }

  const store = auth.mode === 'tenant' ? createPostgresStore() : asAsyncStore(runtimeCtx.store);
  let usage: Usage;
  try {
    usage = await store.usage(auth.storeScope, policy.vendor_id, runtimeCtx.now());
  } catch {
    return json({ error: 'store_unavailable', message: 'Policy velocity store is temporarily unavailable.' }, 503);
  }

  return json({
    policy_id: policy.policy_id,
    rules_version: policy.rules_version,
    approved_vendor_name: policy.vendor_name,
    approved_vendor_id: policy.vendor_id,
    payout_destination: policy.payout_destination,
    currency: policy.currency,
    require_po: policy.require_po,
    po_number: policy.po_number,
    po_amount_minor: policy.po_amount_minor,
    auto_pay_cap_minor: policy.auto_pay_cap_minor,
    velocity_cap_minor_24h: policy.velocity_cap_minor_24h,
    velocity_count_cap_24h: policy.velocity_count_cap_24h,
    vendor_velocity_cap_minor_24h: policy.vendor_velocity_cap_minor_24h,
    vendor_velocity_count_cap_24h: policy.vendor_velocity_count_cap_24h,
    velocity_used_minor_24h: usage.tenantSpend,
    velocity_count_24h: usage.tenantCount,
    vendor_velocity_used_minor_24h: usage.vendorSpend,
    server_bound: true,
  });
}
