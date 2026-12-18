import { canonicalJson } from './canonical';
import { DEMO_POLICY_ID, DEMO_TENANT_ID, RULES_VERSION } from './demo-public';
import { sha256Hex } from './hash';

export type Policy = {
  policy_id: string;
  tenant_id: string;
  vendor_id: string;
  vendor_name: string;
  payout_destination: string;
  currency: string;
  require_po: boolean;
  po_number: string;
  po_amount_minor: number;
  auto_pay_cap_minor: number;
  velocity_cap_minor_24h: number;
  velocity_count_cap_24h: number;
  vendor_velocity_cap_minor_24h: number;
  vendor_velocity_count_cap_24h: number;
  rules_version: string;
};

/** The only v1 policy. Callers reference it by id. They cannot send a replacement. */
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

export function policyHash(policy: Policy): string {
  return `sha256:${sha256Hex(canonicalJson(policy))}`;
}
