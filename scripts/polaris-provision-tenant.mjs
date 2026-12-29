#!/usr/bin/env node
/**
 * One-command Polaris One tenant + API key + policy provisioning CLI.
 *
 * Examples:
 *   # Generate idempotent SQL for Supabase SQL Editor + customer welcome snippet:
 *   node scripts/polaris-provision-tenant.mjs \
 *     --tenant ten_motorcontrols \
 *     --name "MotorControls.com" \
 *     --vendor-name "Primary Industrial Supplier" \
 *     --payout "ACH ****1234" \
 *     --cap-usd 10000 \
 *     --sql
 *
 *   # Apply directly to Supabase (requires SUPABASE_URL and SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY):
 *   node scripts/polaris-provision-tenant.mjs ... --apply
 */

import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{2,79}$/;
const CURRENCY_RE = /^[A-Z]{3,10}$/;
const RULES_VERSION = 'polaris-rules-v1.0.0';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

function usage() {
  console.error(`Usage: node scripts/polaris-provision-tenant.mjs \\
  --tenant ten_<slug> \\
  --name "<Company Name>" \\
  --vendor-name "<Vendor Name>" \\
  --payout "<ACH/IBAN/Stripe Destination>" \\
  --cap-usd <number> \\
  [--policy pol_<slug>_v1] \\
  [--vendor-id ven_<slug>] \\
  [--currency USD] \\
  [--require-po] [--po-number PO-1234] \\
  [--label "Shadow-Mode Pilot Key"] \\
  [--sql | --apply]`);
  process.exit(1);
}

function sqlLit(value) {
  if (value === null || value === undefined) return 'null';
  return `'${String(value).replace(/'/g, "''")}'`;
}

function assertClean(value, label, min, max) {
  const trimmed = String(value ?? '').trim();
  if (trimmed.length < min || trimmed.length > max || /[\r\n\0]/.test(trimmed)) {
    throw new Error(`Invalid ${label} (expected ${min}-${max} single-line chars).`);
  }
  return trimmed;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.tenant || !args.name || !args['vendor-name'] || !args.payout || args['cap-usd'] === undefined) {
    usage();
  }

  const tenantId = String(args.tenant).trim().toLowerCase();
  if (!SLUG_RE.test(tenantId)) throw new Error('Invalid --tenant slug (3-80 lowercase a-z0-9_-).');

  const companyName = assertClean(args.name, '--name', 1, 160);
  const slugSuffix = tenantId.replace(/^ten_/, '');
  const policyId = String(args.policy || `pol_${slugSuffix}_v1`).trim().toLowerCase();
  if (!SLUG_RE.test(policyId)) throw new Error('Invalid --policy slug (3-80 lowercase a-z0-9_-).');

  const vendorId = assertClean(args['vendor-id'] || `ven_${slugSuffix}_primary`, '--vendor-id', 1, 120);
  const vendorName = assertClean(args['vendor-name'], '--vendor-name', 1, 200);
  const payout = assertClean(args.payout, '--payout', 1, 200);
  const currency = String(args.currency || 'USD').trim().toUpperCase();
  if (!CURRENCY_RE.test(currency)) throw new Error('Invalid --currency (3-10 uppercase letters).');

  const capUsd = Number(args['cap-usd']);
  if (!Number.isFinite(capUsd) || capUsd < 0) throw new Error('Invalid --cap-usd.');
  const autoPayCapMinor = Math.round(capUsd * 100);
  const poAmountMinor = args['po-usd'] !== undefined ? Math.round(Number(args['po-usd']) * 100) : autoPayCapMinor;
  const velocityCapMinor24h = Math.max(autoPayCapMinor * 5, 100_000);
  const vendorVelocityCapMinor24h = Math.max(autoPayCapMinor * 3, 100_000);
  const requirePo = Boolean(args['require-po']);
  const poNumber = args['po-number'] ? assertClean(args['po-number'], '--po-number', 1, 120) : null;
  if (requirePo && !poNumber) throw new Error('--po-number is required when --require-po is set.');

  const keyLabel = assertClean(args.label || 'Shadow-Mode Pilot Key', '--label', 1, 120);
  const rawKey = `polaris_live_${randomBytes(24).toString('hex')}`;
  const keyPrefix = rawKey.slice(0, 21);
  const keyHash = createHash('sha256').update(rawKey, 'utf8').digest('hex');

  const sql = [
    'begin;',
    '',
    'insert into public.polaris_tenants (tenant_id, name, status)',
    `values (${sqlLit(tenantId)}, ${sqlLit(companyName)}, 'active')`,
    'on conflict (tenant_id) do update',
    '  set name = excluded.name, status = excluded.status;',
    '',
    'insert into public.polaris_api_keys (tenant_id, key_prefix, key_hash, label)',
    `values (${sqlLit(tenantId)}, ${sqlLit(keyPrefix)}, ${sqlLit(keyHash)}, ${sqlLit(keyLabel)})`,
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
    `  ${sqlLit(policyId)}, ${sqlLit(tenantId)}, ${sqlLit(vendorId)}, ${sqlLit(vendorName)}, ${sqlLit(payout)}, ${sqlLit(currency)},`,
    `  ${requirePo ? 'true' : 'false'}, ${sqlLit(poNumber)}, ${poAmountMinor}, ${autoPayCapMinor},`,
    `  ${velocityCapMinor24h}, 50,`,
    `  ${vendorVelocityCapMinor24h}, 25,`,
    `  ${sqlLit(RULES_VERSION)}, true`,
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

  if (args.apply) {
    const url = (process.env.SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !key) {
      throw new Error('--apply requires SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).');
    }
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const t = await client.from('polaris_tenants').upsert({ tenant_id: tenantId, name: companyName, status: 'active' });
    if (t.error) throw new Error(`polaris_tenants upsert failed: ${t.error.message}`);
    const k = await client
      .from('polaris_api_keys')
      .insert({ tenant_id: tenantId, key_prefix: keyPrefix, key_hash: keyHash, label: keyLabel });
    if (k.error) throw new Error(`polaris_api_keys insert failed: ${k.error.message}`);
    const p = await client.from('polaris_policies').upsert({
      policy_id: policyId,
      tenant_id: tenantId,
      vendor_id: vendorId,
      vendor_name: vendorName,
      payout_destination: payout,
      currency,
      require_po: requirePo,
      po_number: poNumber,
      po_amount_minor: poAmountMinor,
      auto_pay_cap_minor: autoPayCapMinor,
      velocity_cap_minor_24h: velocityCapMinor24h,
      velocity_count_cap_24h: 50,
      vendor_velocity_cap_minor_24h: vendorVelocityCapMinor24h,
      vendor_velocity_count_cap_24h: 25,
      rules_version: RULES_VERSION,
      active: true,
    });
    if (p.error) throw new Error(`polaris_policies upsert failed: ${p.error.message}`);
    console.log('Applied tenant, API key hash, and policy to Supabase.\n');
  } else {
    console.log('=== 1. PASTE INTO SUPABASE SQL EDITOR ===\n');
    console.log(sql);
    console.log('');
  }

  console.log('=== 2. ONE-TIME CUSTOMER CREDENTIALS (SHARE SECURELY) ===\n');
  console.log(`Tenant ID:   ${tenantId}`);
  console.log(`Policy ID:   ${policyId}`);
  console.log(`API Key:     ${rawKey}`);
  console.log(`Key Prefix:  ${keyPrefix}`);
  console.log(`Auto Cap:    ${(autoPayCapMinor / 100).toFixed(2)} ${currency}`);
  console.log(`Public Key:  https://polarisone.xyz/api/v1/polaris/keys/ed25519_polaris_v1`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
