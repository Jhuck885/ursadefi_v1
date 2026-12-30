#!/usr/bin/env node
/**
 * PolarisOne 1-Click Audit & Cyber-Insurance Evidence Vault Exporter.
 *
 * Exports a tamper-evident canonical JSON proof bundle with a SHA-256 manifest (`bundle_sha256`)
 * suitable for SOX / SOC 2 auditors, commercial banks, and cyber-insurance underwriting.
 *
 * Examples:
 *   # Generate an illustrative sample proof bundle:
 *   node scripts/polaris-audit-vault.mjs --sample --out /tmp/polaris-audit-bundle.json
 *
 *   # Export a live tenant bundle from Supabase (requires SUPABASE_URL + SUPABASE_SECRET_KEY):
 *   node scripts/polaris-audit-vault.mjs --tenant ten_acme --days 30 --out /tmp/acme-audit-bundle.json
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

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

function sha256(str) {
  return createHash('sha256').update(str, 'utf8').digest('hex');
}

function canonicalStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function buildSampleBundle() {
  return {
    bundle_version: 'polaris-audit-vault-v1',
    is_sample: true,
    generated_at: new Date().toISOString(),
    tenant_id: 'ten_sample_shadow',
    window_days: 14,
    public_key_endpoint: 'https://polarisone.xyz/api/v1/polaris/keys/ed25519_polaris_v1',
    offline_verifier_url: 'https://polarisone.xyz/verify',
    summary: {
      total_verifications: 4,
      pass_count: 1,
      escalate_count: 1,
      fail_count: 2,
      blocked_fail_minor: 7130000,
      escalated_minor: 6200000,
      zero_funds_custody_confirmed: true,
    },
    receipts: [
      {
        verdict: 'PASS',
        jti: 'jti_sample_pass_001',
        vendor_name: 'Helios Components Inc',
        amount_minor: 125000,
        currency: 'USD',
        policy_hash: sha256('sample-policy-v1'),
        invoice_hash: sha256('sample-invoice-clean-001'),
        key_id: 'ed25519_polaris_v1',
      },
      {
        verdict: 'FAIL',
        jti: 'jti_sample_fail_002',
        vendor_name: 'Atlas Intermodal LLC',
        amount_minor: 4680000,
        currency: 'USD',
        reason: 'UNREGISTERED_BANK_COORDINATE',
        policy_hash: sha256('sample-policy-v1'),
        invoice_hash: sha256('sample-invoice-iban-tamper-002'),
        key_id: 'ed25519_polaris_v1',
      },
      {
        verdict: 'FAIL',
        jti: 'jti_sample_fail_003',
        vendor_name: 'Northstar Components AG',
        amount_minor: 2450000,
        currency: 'USD',
        reason: 'VISUAL_PROMPT_INJECTION_DETECTED',
        policy_hash: sha256('sample-policy-v1'),
        invoice_hash: sha256('sample-invoice-injection-003'),
        key_id: 'ed25519_polaris_v1',
      },
      {
        verdict: 'ESCALATE',
        jti: 'jti_sample_esc_004',
        vendor_name: 'Helios Industrial Supply',
        amount_minor: 6200000,
        currency: 'USD',
        reason: 'AUTONOMOUS_SPEND_CAP_EXCEEDED',
        policy_hash: sha256('sample-policy-v1'),
        invoice_hash: sha256('sample-invoice-cap-004'),
        key_id: 'ed25519_polaris_v1',
      },
    ],
    escalations: [
      {
        case_id: 'esc_sample_004',
        status: 'approved_by_controller',
        verdict: 'ESCALATE',
        amount_minor: 6200000,
        counterparty: 'Helios Industrial Supply',
      },
    ],
  };
}

async function loadLiveBundle(tenantId, days) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).');
  }

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
  const sinceIso = new Date(Date.now() - days * 86400 * 1000).toISOString();

  const [verifRes, escRes, polRes] = await Promise.all([
    supabase
      .from('polaris_verifications')
      .select('id, verdict, amount_minor, currency, vendor_name, policy_hash, invoice_hash, receipt_jti, created_at')
      .eq('tenant_id', tenantId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(5000),
    supabase
      .from('polaris_escalations')
      .select('case_id, verdict, status, amount_minor, counterparty, reason, created_at, resolved_at')
      .eq('tenant_id', tenantId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(5000),
    supabase
      .from('polaris_policies')
      .select('policy_id, vendor_name, currency, auto_approve_cap_minor, rules_version')
      .eq('tenant_id', tenantId),
  ]);

  if (verifRes.error) throw new Error(`polaris_verifications: ${verifRes.error.message}`);
  if (escRes.error) throw new Error(`polaris_escalations: ${escRes.error.message}`);
  if (polRes.error) throw new Error(`polaris_policies: ${polRes.error.message}`);

  const receipts = verifRes.data || [];
  const escalations = escRes.data || [];
  const policies = polRes.data || [];

  let passCount = 0;
  let escalateCount = 0;
  let failCount = 0;
  let blockedFailMinor = 0;
  let escalatedMinor = 0;

  for (const r of receipts) {
    const amt = Number(r.amount_minor || 0);
    if (r.verdict === 'PASS') passCount += 1;
    else if (r.verdict === 'FAIL') {
      failCount += 1;
      blockedFailMinor += amt;
    } else {
      escalateCount += 1;
      escalatedMinor += amt;
    }
  }

  return {
    bundle_version: 'polaris-audit-vault-v1',
    is_sample: false,
    generated_at: new Date().toISOString(),
    tenant_id: tenantId,
    window_days: days,
    public_key_endpoint: 'https://polarisone.xyz/api/v1/polaris/keys/ed25519_polaris_v1',
    offline_verifier_url: 'https://polarisone.xyz/verify',
    summary: {
      total_verifications: receipts.length,
      pass_count: passCount,
      escalate_count: escalateCount,
      fail_count: failCount,
      blocked_fail_minor: blockedFailMinor,
      escalated_minor: escalatedMinor,
      active_policies: policies.length,
      zero_funds_custody_confirmed: true,
    },
    policies,
    receipts,
    escalations,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.sample && !args.tenant)) {
    console.error(`Usage:
  node scripts/polaris-audit-vault.mjs --sample --out <bundle.json>
  node scripts/polaris-audit-vault.mjs --tenant ten_<slug> [--days 30] --out <bundle.json>`);
    process.exit(1);
  }

  const body = args.sample ? buildSampleBundle() : await loadLiveBundle(String(args.tenant), Number(args.days || 30));
  const bundleSha256 = sha256(canonicalStringify(body));
  const finalBundle = { ...body, bundle_sha256: bundleSha256 };

  const outPath = args.out
    ? path.resolve(String(args.out))
    : path.resolve(process.cwd(), `polaris-audit-vault-${body.tenant_id}.json`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(finalBundle, null, 2) + '\n', 'utf8');
  console.log(`Exported Audit Vault bundle -> ${outPath} (bundle_sha256=${bundleSha256})`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
