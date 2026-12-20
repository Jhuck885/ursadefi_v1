import { canonicalJson } from './canonical';
import { DEMO_POLICY_ID, DEMO_TENANT_ID, RULES_VERSION } from './demo-public';
import { sha256Hex } from './hash';
import { polarisAdminClient } from './supabase';

export type Policy = {
  policy_id: string;
  tenant_id: string;
  vendor_id: string;
  vendor_name: string;
  payout_destination: string;
  currency: string;
  require_po: boolean;
  po_number: string | null;
  po_amount_minor: number;
  auto_pay_cap_minor: number;
  velocity_cap_minor_24h: number;
  velocity_count_cap_24h: number;
  vendor_velocity_cap_minor_24h: number;
  vendor_velocity_count_cap_24h: number;
  rules_version: string;
};

/** Demo policy used when authenticated with the public sandbox credential. */
export const DEMO_POLICY: Policy = {
  policy_id: DEMO_POLICY_ID,
  tenant_id: DEMO_TENANT_ID,
  vendor_id: 'ven_helios',
  vendor_name: 'Helios Components',
  payout_destination: 'ACH ****4821',
  currency: 'USD',
  require_po: true,
  po_number: 'PO-10482',
  po_amount_minor: 428000,
  auto_pay_cap_minor: 1000000,
  velocity_cap_minor_24h: 2500000,
  velocity_count_cap_24h: 40,
  vendor_velocity_cap_minor_24h: 2000000,
  vendor_velocity_count_cap_24h: 20,
  rules_version: RULES_VERSION,
};

export const SEEDED_VELOCITY_MINOR = 620000;

export function policyFor(tenantId: string, policyId: string): Policy | null {
  if (tenantId === DEMO_POLICY.tenant_id && policyId === DEMO_POLICY.policy_id) return DEMO_POLICY;
  return null;
}

function nonNegSafeInt(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return null;
  return n;
}

/**
 * Loads a server-bound policy for the authenticated tenant. Demo traffic resolves
 * DEMO_POLICY in-process; real tenant traffic reads public.polaris_policies.
 */
export async function loadPolicy(tenantId: string, policyId: string): Promise<Policy | null> {
  if (tenantId === DEMO_TENANT_ID) return policyFor(tenantId, policyId);
  const client = polarisAdminClient();
  if (!client) return null;

  const { data, error } = await client
    .from('polaris_policies')
    .select(
      'policy_id, tenant_id, vendor_id, vendor_name, payout_destination, currency, require_po, po_number, po_amount_minor, auto_pay_cap_minor, velocity_cap_minor_24h, velocity_count_cap_24h, vendor_velocity_cap_minor_24h, vendor_velocity_count_cap_24h, rules_version',
    )
    .eq('tenant_id', tenantId)
    .eq('policy_id', policyId)
    .eq('active', true)
    .maybeSingle();

  if (error || !data) return null;
  const poAmountMinor = nonNegSafeInt(data.po_amount_minor);
  const autoPayCapMinor = nonNegSafeInt(data.auto_pay_cap_minor);
  const velocityCapMinor = nonNegSafeInt(data.velocity_cap_minor_24h);
  const velocityCountCap = nonNegSafeInt(data.velocity_count_cap_24h);
  const vendorVelocityCapMinor = nonNegSafeInt(data.vendor_velocity_cap_minor_24h);
  const vendorVelocityCountCap = nonNegSafeInt(data.vendor_velocity_count_cap_24h);
  if (
    poAmountMinor === null ||
    autoPayCapMinor === null ||
    velocityCapMinor === null ||
    velocityCountCap === null ||
    vendorVelocityCapMinor === null ||
    vendorVelocityCountCap === null
  ) {
    return null;
  }

  return {
    policy_id: String(data.policy_id),
    tenant_id: String(data.tenant_id),
    vendor_id: String(data.vendor_id),
    vendor_name: String(data.vendor_name),
    payout_destination: String(data.payout_destination),
    currency: String(data.currency),
    require_po: Boolean(data.require_po),
    po_number: typeof data.po_number === 'string' ? data.po_number : null,
    po_amount_minor: poAmountMinor,
    auto_pay_cap_minor: autoPayCapMinor,
    velocity_cap_minor_24h: velocityCapMinor,
    velocity_count_cap_24h: velocityCountCap,
    vendor_velocity_cap_minor_24h: vendorVelocityCapMinor,
    vendor_velocity_count_cap_24h: vendorVelocityCountCap,
    rules_version: typeof data.rules_version === 'string' ? data.rules_version : RULES_VERSION,
  };
}

export function policyHash(policy: Policy): string {
  return `sha256:${sha256Hex(canonicalJson(policy))}`;
}
