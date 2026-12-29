import { randomBytes } from 'node:crypto';
import { RULES_VERSION } from './demo-public';
import { sha256Hex } from './hash';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{2,79}$/;
const CURRENCY_RE = /^[A-Z]{3,10}$/;

export type TenantProvisionInput = {
  tenantId: string;
  companyName: string;
  policyId?: string;
  vendorId?: string;
  vendorName: string;
  payoutDestination: string;
  currency?: string;
  requirePo?: boolean;
  poNumber?: string | null;
  poAmountMinor?: number;
  autoPayCapMinor: number;
  velocityCapMinor24h?: number;
  velocityCountCap24h?: number;
  vendorVelocityCapMinor24h?: number;
  vendorVelocityCountCap24h?: number;
  keyLabel?: string;
  rawApiKey?: string;
};

export type TenantProvisionPlan = {
  tenant: {
    tenant_id: string;
    name: string;
    status: 'active';
  };
  apiKey: {
    raw_key: string;
    key_prefix: string;
    key_hash: string;
    label: string;
  };
  policy: {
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
    active: true;
  };
};

export function generateTenantApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const token = randomBytes(24).toString('hex');
  const rawKey = `polaris_live_${token}`;
  return {
    rawKey,
    keyPrefix: rawKey.slice(0, 21), // polaris_live_ (13) + 8 hex = 21 chars (within 4..24 check)
    keyHash: sha256Hex(rawKey),
  };
}

function assertBoundedString(value: string, label: string, min: number, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new Error(`${label} must be between ${min} and ${max} characters.`);
  }
  if (/[\r\n\0]/.test(trimmed)) {
    throw new Error(`${label} must not contain control characters or line breaks.`);
  }
  return trimmed;
}

function assertNonNegInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer in minor units.`);
  }
  return value;
}

export function buildTenantProvisionPlan(input: TenantProvisionInput): TenantProvisionPlan {
  const tenantId = input.tenantId.trim().toLowerCase();
  if (!SLUG_RE.test(tenantId)) {
    throw new Error('tenantId must be 3-80 lowercase alphanumeric characters, hyphens, or underscores.');
  }

  const companyName = assertBoundedString(input.companyName, 'companyName', 1, 160);
  const slugSuffix = tenantId.replace(/^ten_/, '');
  const policyId = (input.policyId?.trim() || `pol_${slugSuffix}_v1`).toLowerCase();
  if (!SLUG_RE.test(policyId)) {
    throw new Error('policyId must be 3-80 lowercase alphanumeric characters, hyphens, or underscores.');
  }

  const vendorId = assertBoundedString(input.vendorId ?? `ven_${slugSuffix}_primary`, 'vendorId', 1, 120);
  const vendorName = assertBoundedString(input.vendorName, 'vendorName', 1, 200);
  const payoutDestination = assertBoundedString(input.payoutDestination, 'payoutDestination', 1, 200);
  const currency = (input.currency?.trim() || 'USD').toUpperCase();
  if (!CURRENCY_RE.test(currency)) {
    throw new Error('currency must be 3-10 uppercase letters (e.g. USD).');
  }

  const autoPayCapMinor = assertNonNegInt(input.autoPayCapMinor, 'autoPayCapMinor');
  const poAmountMinor = assertNonNegInt(input.poAmountMinor ?? autoPayCapMinor, 'poAmountMinor');
  const velocityCapMinor24h = assertNonNegInt(
    input.velocityCapMinor24h ?? Math.max(autoPayCapMinor * 5, 100_000),
    'velocityCapMinor24h',
  );
  const velocityCountCap24h = assertNonNegInt(input.velocityCountCap24h ?? 50, 'velocityCountCap24h');
  const vendorVelocityCapMinor24h = assertNonNegInt(
    input.vendorVelocityCapMinor24h ?? Math.max(autoPayCapMinor * 3, 100_000),
    'vendorVelocityCapMinor24h',
  );
  const vendorVelocityCountCap24h = assertNonNegInt(input.vendorVelocityCountCap24h ?? 25, 'vendorVelocityCountCap24h');

  const requirePo = Boolean(input.requirePo ?? false);
  const poNumber =
    input.poNumber === undefined || input.poNumber === null || input.poNumber.trim() === ''
      ? null
      : assertBoundedString(input.poNumber, 'poNumber', 1, 120);
  if (requirePo && !poNumber) {
    throw new Error('poNumber is required when requirePo is true.');
  }

  const keyLabel = assertBoundedString(input.keyLabel ?? 'Shadow-Mode Pilot Key', 'keyLabel', 1, 120);
  const generated = input.rawApiKey
    ? {
        rawKey: assertBoundedString(input.rawApiKey, 'rawApiKey', 24, 160),
        keyPrefix: input.rawApiKey.trim().slice(0, 21),
        keyHash: sha256Hex(input.rawApiKey.trim()),
      }
    : generateTenantApiKey();

  return {
    tenant: {
      tenant_id: tenantId,
      name: companyName,
      status: 'active',
    },
    apiKey: {
      raw_key: generated.rawKey,
      key_prefix: generated.keyPrefix,
      key_hash: generated.keyHash,
      label: keyLabel,
    },
    policy: {
      policy_id: policyId,
      tenant_id: tenantId,
      vendor_id: vendorId,
      vendor_name: vendorName,
      payout_destination: payoutDestination,
      currency,
      require_po: requirePo,
      po_number: poNumber,
      po_amount_minor: poAmountMinor,
      auto_pay_cap_minor: autoPayCapMinor,
      velocity_cap_minor_24h: velocityCapMinor24h,
      velocity_count_cap_24h: velocityCountCap24h,
      vendor_velocity_cap_minor_24h: vendorVelocityCapMinor24h,
      vendor_velocity_count_cap_24h: vendorVelocityCountCap24h,
      rules_version: RULES_VERSION,
      active: true,
    },
  };
}

function sqlLit(value: string | null): string {
  if (value === null) return 'null';
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Renders an idempotent SQL transaction for Supabase SQL Editor.
 * Only the SHA-256 hash and non-secret prefix of the API key are stored.
 */
export function renderProvisionSql(plan: TenantProvisionPlan): string {
  const { tenant, apiKey, policy } = plan;
  return [
    'begin;',
    '',
    'insert into public.polaris_tenants (tenant_id, name, status)',
    `values (${sqlLit(tenant.tenant_id)}, ${sqlLit(tenant.name)}, ${sqlLit(tenant.status)})`,
    'on conflict (tenant_id) do update',
    '  set name = excluded.name,',
    '      status = excluded.status;',
    '',
    'insert into public.polaris_api_keys (tenant_id, key_prefix, key_hash, label)',
    `values (${sqlLit(tenant.tenant_id)}, ${sqlLit(apiKey.key_prefix)}, ${sqlLit(apiKey.key_hash)}, ${sqlLit(apiKey.label)})`,
    'on conflict (key_hash) do nothing;',
    '',
    'insert into public.polaris_policies (',
    '  policy_id, tenant_id, vendor_id, vendor_name, payout_destination, currency,',
    '  require_po, po_number, po_amount_minor, auto_pay_cap_minor,',
    '  velocity_cap_minor_24h, velocity_count_cap_24h,',
    '  vendor_velocity_cap_minor_24h, vendor_velocity_count_cap_24h,',
    '  rules_version, active',
    ')',
    'values (',
    `  ${sqlLit(policy.policy_id)}, ${sqlLit(policy.tenant_id)}, ${sqlLit(policy.vendor_id)}, ${sqlLit(policy.vendor_name)}, ${sqlLit(policy.payout_destination)}, ${sqlLit(policy.currency)},`,
    `  ${policy.require_po ? 'true' : 'false'}, ${sqlLit(policy.po_number)}, ${policy.po_amount_minor}, ${policy.auto_pay_cap_minor},`,
    `  ${policy.velocity_cap_minor_24h}, ${policy.velocity_count_cap_24h},`,
    `  ${policy.vendor_velocity_cap_minor_24h}, ${policy.vendor_velocity_count_cap_24h},`,
    `  ${sqlLit(policy.rules_version)}, true`,
    ')',
    'on conflict (policy_id) do update',
    '  set vendor_id = excluded.vendor_id,',
    '      vendor_name = excluded.vendor_name,',
    '      payout_destination = excluded.payout_destination,',
    '      currency = excluded.currency,',
    '      require_po = excluded.require_po,',
    '      po_number = excluded.po_number,',
    '      po_amount_minor = excluded.po_amount_minor,',
    '      auto_pay_cap_minor = excluded.auto_pay_cap_minor,',
    '      velocity_cap_minor_24h = excluded.velocity_cap_minor_24h,',
    '      velocity_count_cap_24h = excluded.velocity_count_cap_24h,',
    '      vendor_velocity_cap_minor_24h = excluded.vendor_velocity_cap_minor_24h,',
    '      vendor_velocity_count_cap_24h = excluded.vendor_velocity_count_cap_24h,',
    '      active = true,',
    '      updated_at = now();',
    '',
    'commit;',
  ].join('\n');
}

export function renderWelcomeKit(plan: TenantProvisionPlan): string {
  const capMajor = (plan.policy.auto_pay_cap_minor / 100).toFixed(2);
  return [
    `# Polaris One Shadow-Mode Pilot Credentials — ${plan.tenant.name}`,
    '',
    `- **API Base URL:** https://polarisone.xyz`,
    `- **Tenant ID:** \`${plan.tenant.tenant_id}\``,
    `- **Policy ID:** \`${plan.policy.policy_id}\` (autonomous cap: ${capMajor} ${plan.policy.currency})`,
    `- **API Key (shown once — store in your secrets manager):** \`${plan.apiKey.raw_key}\``,
    `- **Production Ed25519 Public Key:** https://polarisone.xyz/api/v1/polaris/keys/ed25519_polaris_v1`,
    '',
    '## Quickstart (Python)',
    '```bash',
    'pip install polaris-guard',
    '```',
    '```python',
    'import os',
    'from polaris_guard import PolarisGuard',
    '',
    'guard = PolarisGuard(',
    '    api_key=os.environ["POLARIS_API_KEY"],',
    `    policy_id="${plan.policy.policy_id}",`,
    ')',
    'res = guard.scan_transaction(',
    '    domain="erp_sap",',
    '    agent_id="ap-shadow-pilot",',
    '    action_type="approve_invoice",',
    `    counterparty="${plan.policy.vendor_name}",`,
    `    destination="${plan.policy.payout_destination}",`,
    '    amount_minor=10000,',
    `    currency="${plan.policy.currency}",`,
    '    claim_summary="Shadow-mode verification check",',
    '    mode="shadow",',
    ')',
    'print(res["receipt"]["verdict"], res["receipt"]["jti"])',
    '```',
    '',
    '## Quickstart (TypeScript / Node)',
    '```bash',
    'npm install @polarisone/guard',
    '```',
  ].join('\n');
}
