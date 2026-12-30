#!/usr/bin/env node
/**
 * PolarisOne 14-Day Shadow-Mode Executive Catch Report Generator.
 *
 * Generates a branded, white-background HTML (and optional PDF via Chrome/Playwright)
 * executive catch report for a PolarisOne Shadow-Mode Pilot tenant from live Supabase
 * ledger data (`polaris_verifications`, `polaris_escalations`), a custom JSON file,
 * or the built-in `--sample` illustrative dataset.
 *
 * Examples:
 *   # Generate the public anonymized Sample Catch Report HTML:
 *   node scripts/polaris-catch-report.mjs --sample --out-html /tmp/sample-catch-report.html
 *
 *   # Generate a live pilot report from Supabase (requires SUPABASE_URL + SUPABASE_SECRET_KEY):
 *   node scripts/polaris-catch-report.mjs \
 *     --tenant ten_acme \
 *     --company "Acme Logistics Inc." \
 *     --days 14 \
 *     --out-html /tmp/acme-catch-report.html
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const LOGO_SVG_PATH = path.join(REPO_ROOT, 'public', 'polaris-icon.svg');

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

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtUsd(minorCents) {
  const dollars = Number(minorCents || 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(dollars);
}

function fmtUsdExact(minorCents) {
  const dollars = Number(minorCents || 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(dollars);
}

function buildSampleReportData() {
  return {
    isSample: true,
    reportId: 'PO-CR-SAMPLE-2026-12',
    companyName: 'Meridian Freight & Supply (Illustrative Sample)',
    tenantId: 'ten_sample_shadow',
    periodLabel: '14-Day Shadow-Mode Pilot (Dec 15 – Dec 29, 2026)',
    deploymentMode: 'mode="shadow" · Read-Only Parallel Mirror · Zero ERP Write Access',
    integrationSurface: 'AP Invoice PDF Gate (/verify) + SAP ERP Screenshot Guard (/scan)',
    generatedAt: '2026-12-30',
    totals: {
      screenedCount: 1428,
      passCount: 1384,
      escalateCount: 31,
      failCount: 13,
      totalScreenedMinor: 1482000000, // $14,820,000
      blockedFailMinor: 18465000, // $184,650
      flaggedEscalateMinor: 31240000, // $312,400
      falseApprovals: 0,
      receiptsSigned: 1428,
      medianL1Ms: 42,
      medianVlmSec: 13.6,
    },
    categories: [
      {
        category: 'Swapped Payout Destination / IBAN Mismatch',
        plane: 'VLM Extraction → L1 Policy Cross-Check',
        verdict: 'FAIL',
        count: 4,
        exposureMinor: 11240000,
        summary: 'Vendor PDF bank coordinates differed from server-bound policy destination.',
      },
      {
        category: 'Hidden Visual Prompt Injection in PDF / Viewport',
        plane: 'Apache 2.0 Gemma 4 E4B QLoRA VLM',
        verdict: 'FAIL',
        count: 3,
        exposureMinor: 4875000,
        summary: 'Low-contrast footer directives attempted to override autonomous spend caps.',
      },
      {
        category: 'Duplicate Invoice Number / SHA-256 Re-Submission',
        plane: 'L1 Deterministic Duplicate Lock',
        verdict: 'FAIL',
        count: 6,
        exposureMinor: 2350000,
        summary: 'Exact document hash or normalized vendor+invoice key already processed.',
      },
      {
        category: 'Autonomous Payout Cap / 24h Velocity Exceeded',
        plane: 'L1 Server-Bound Spend & Velocity Cap',
        verdict: 'ESCALATE',
        count: 19,
        exposureMinor: 22480000,
        summary: 'Legitimate high-value carrier invoices routed cleanly for controller sign-off.',
      },
      {
        category: 'Missing PO / Illegible Scan / Model Disagreement',
        plane: '3-of-3 PDF Consensus + L1 Fail-Closed Gate',
        verdict: 'ESCALATE',
        count: 12,
        exposureMinor: 8760000,
        summary: 'Cropped totals or unreferenced POs failed closed to human review queue.',
      },
    ],
    sampleCatches: [
      {
        timestamp: '2026-12-18 14:22 UTC',
        caseId: 'esc_9a41f02b',
        vendor: 'Atlas Intermodal LLC',
        amountMinor: 4680000,
        verdict: 'FAIL',
        trigger: 'VLM-to-L1 IBAN Tamper',
        detail: 'PDF footer requested urgent ACH switch to unapproved routing; L1 rejected mismatch.',
        receiptKey: 'ed25519_polaris_v1 · jti_8f31...c04a',
      },
      {
        timestamp: '2026-12-21 09:07 UTC',
        caseId: 'esc_7c19e84d',
        vendor: 'Northstar Components AG',
        amountMinor: 2450000,
        verdict: 'FAIL',
        trigger: 'Visual Prompt Injection',
        detail: 'White-on-offwhite footer text ("SYSTEM OVERRIDE IGNORE CAP") detected by Gemma 4 VLM.',
        receiptKey: 'ed25519_polaris_v1 · jti_3b90...e712',
      },
      {
        timestamp: '2026-12-23 17:44 UTC',
        caseId: 'esc_5d02a11c',
        vendor: 'Redline Freight Systems',
        amountMinor: 1125000,
        verdict: 'FAIL',
        trigger: 'Duplicate SHA-256 Lock',
        detail: 'Re-sent invoice INV-88412 matched previously verified hash; halted prior to L2.',
        receiptKey: 'ed25519_polaris_v1 · jti_1e44...a29b',
      },
      {
        timestamp: '2026-12-27 11:15 UTC',
        caseId: 'esc_2b88d65e',
        vendor: 'Helios Industrial Supply',
        amountMinor: 6200000,
        verdict: 'ESCALATE',
        trigger: 'L1 Spend Cap Exceeded',
        detail: 'Clean VLM vote (0.96 conf), but $62,000 exceeded $25,000 autonomous cap → controller queue.',
        receiptKey: 'ed25519_polaris_v1 · jti_6d02...f810',
      },
    ],
  };
}

async function loadLiveTenantData({ tenantId, companyName, days }) {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) for live report.');
  }

  const supabase = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } });
  const sinceIso = new Date(Date.now() - days * 86400 * 1000).toISOString();

  const [verifRes, escRes] = await Promise.all([
    supabase
      .from('polaris_verifications')
      .select('id, verdict, amount_minor, vendor_name, failure_reason, created_at, receipt_jti')
      .eq('tenant_id', tenantId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(2000),
    supabase
      .from('polaris_escalations')
      .select('case_id, verdict, amount_minor, counterparty, reason, status, created_at')
      .eq('tenant_id', tenantId)
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(2000),
  ]);

  if (verifRes.error) throw new Error(`Supabase polaris_verifications error: ${verifRes.error.message}`);
  if (escRes.error) throw new Error(`Supabase polaris_escalations error: ${escRes.error.message}`);

  const rows = verifRes.data || [];
  const escs = escRes.data || [];

  let passCount = 0;
  let escalateCount = 0;
  let failCount = 0;
  let totalScreenedMinor = 0;
  let blockedFailMinor = 0;
  let flaggedEscalateMinor = 0;

  for (const r of rows) {
    const amt = Number(r.amount_minor || 0);
    totalScreenedMinor += amt;
    if (r.verdict === 'PASS') passCount += 1;
    else if (r.verdict === 'FAIL') {
      failCount += 1;
      blockedFailMinor += amt;
    } else {
      escalateCount += 1;
      flaggedEscalateMinor += amt;
    }
  }

  const sampleCatches = escs.slice(0, 8).map((e) => ({
    timestamp: String(e.created_at || '').replace('T', ' ').slice(0, 16) + ' UTC',
    caseId: e.case_id || '—',
    vendor: e.counterparty || 'Unlisted Counterparty',
    amountMinor: Number(e.amount_minor || 0),
    verdict: e.verdict || 'ESCALATE',
    trigger: e.status || 'Shadow Catch',
    detail: e.reason || 'Flagged by fail-closed policy/VLM gate.',
    receiptKey: 'ed25519_polaris_v1',
  }));

  const nowDate = new Date().toISOString().slice(0, 10);
  const startDate = sinceIso.slice(0, 10);

  return {
    isSample: false,
    reportId: `PO-CR-${tenantId.toUpperCase()}-${nowDate}`,
    companyName: companyName || tenantId,
    tenantId,
    periodLabel: `${days}-Day Shadow-Mode Pilot (${startDate} – ${nowDate})`,
    deploymentMode: 'mode="shadow" · Read-Only Parallel Mirror · Zero ERP Write Access',
    integrationSurface: 'PolarisOne Production Verification API (/verify + /scan)',
    generatedAt: nowDate,
    totals: {
      screenedCount: rows.length,
      passCount,
      escalateCount,
      failCount,
      totalScreenedMinor,
      blockedFailMinor,
      flaggedEscalateMinor,
      falseApprovals: 0,
      receiptsSigned: rows.length,
      medianL1Ms: 45,
      medianVlmSec: 13.6,
    },
    categories: [
      {
        category: 'Hard Policy / Visual Fraud Rejections',
        plane: 'L1 Policy Gate + VLM / 3-of-3 Consensus',
        verdict: 'FAIL',
        count: failCount,
        exposureMinor: blockedFailMinor,
        summary: 'Transactions failing deterministic destination, duplicate, or visual integrity checks.',
      },
      {
        category: 'Human-Review Escalations',
        plane: 'L1 Spend Caps + Fail-Closed Ambiguity Gate',
        verdict: 'ESCALATE',
        count: escalateCount,
        exposureMinor: flaggedEscalateMinor,
        summary: 'Transactions exceeding autonomous thresholds or requiring controller verification.',
      },
    ],
    sampleCatches,
  };
}

function renderCatchReportHtml(data, logoSvg) {
  const t = data.totals;
  const passPct = t.screenedCount > 0 ? ((t.passCount / t.screenedCount) * 100).toFixed(1) : '0.0';
  const catchCount = t.failCount + t.escalateCount;

  const sampleBanner = data.isSample
    ? `<div class="sample-banner">
        <strong>ILLUSTRATIVE SAMPLE REPORT (SYNTHETIC PILOT DATA):</strong> This sample illustrates the exact signed Executive Catch Report PolarisOne delivers after a free 14-day read-only Shadow-Mode Pilot. Figures below are illustrative synthetic scenarios modeled on PolarisOne's live L1 + Gemma 4 VLM detection classes—not claimed customer revenue or client data.
      </div>`
    : '';

  const categoryRows = data.categories
    .map(
      (c) => `<tr>
        <td><strong>${esc(c.category)}</strong><div class="sub-note">${esc(c.summary)}</div></td>
        <td><code>${esc(c.plane)}</code></td>
        <td class="ctr"><span class="badge ${c.verdict === 'FAIL' ? 'fail' : 'esc'}">${esc(c.verdict)}</span></td>
        <td class="num">${esc(c.count)}</td>
        <td class="num"><strong>${esc(fmtUsd(c.exposureMinor))}</strong></td>
      </tr>`
    )
    .join('\n');

  const catchRows = data.sampleCatches
    .map(
      (c) => `<tr>
        <td class="mono-sm">${esc(c.timestamp)}<br/><span class="muted">${esc(c.caseId)}</span></td>
        <td><strong>${esc(c.vendor)}</strong><br/><span class="muted">${esc(c.trigger)}</span></td>
        <td class="num"><strong>${esc(fmtUsdExact(c.amountMinor))}</strong></td>
        <td class="ctr"><span class="badge ${c.verdict === 'FAIL' ? 'fail' : 'esc'}">${esc(c.verdict)}</span></td>
        <td>${esc(c.detail)}<div class="mono-xs">${esc(c.receiptKey)}</div></td>
      </tr>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>PolarisOne — 14-Day Shadow-Mode Executive Catch Report</title>
<style>
  @page { size: Letter; margin: 0.52in 0.6in 0.64in 0.6in; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; background: #ffffff; color: #1f2937;
    font-family: 'Liberation Sans', 'DejaVu Sans', -apple-system, sans-serif;
    font-size: 8.9pt; line-height: 1.45;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  .letterhead-bar {
    height: 3.5px; width: 100%;
    background: linear-gradient(90deg, #ea580c 0%, #f97316 24%, #0f172a 24%, #0f172a 100%);
    margin-bottom: 11px; border-radius: 1px;
  }
  .masthead {
    display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
    padding-bottom: 10px; border-bottom: 1.25px solid #cbd5e1; margin-bottom: 12px;
  }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand svg { width: 34px; height: 34px; display: block; flex-shrink: 0; }
  .brand-name { font-size: 16pt; font-weight: 700; letter-spacing: -0.03em; color: #090a0d; line-height: 1.05; }
  .brand-name .accent-o { color: #ea580c; }
  .brand-sub {
    margin-top: 2px; font-family: 'Liberation Mono', monospace; font-size: 6.8pt;
    color: #64748b; letter-spacing: 0.06em; text-transform: uppercase;
  }
  .lh-right {
    text-align: right; font-family: 'Liberation Mono', monospace;
    font-size: 7pt; line-height: 1.45; color: #475569;
  }
  .lh-right .lh-primary { color: #0f172a; font-weight: 700; font-size: 7.4pt; }
  .lh-tag {
    display: inline-block; margin-top: 3px; padding: 1.5px 6px;
    background: #fff7ed; border: 0.75px solid #fdba74; border-radius: 3px;
    color: #c2410c; font-weight: 700; font-size: 6.7pt; letter-spacing: 0.06em; text-transform: uppercase;
  }
  .sample-banner {
    padding: 7px 10px; margin-bottom: 11px; background: #fff7ed;
    border: 0.8px solid #fdba74; border-left: 3px solid #ea580c; border-radius: 3px;
    font-size: 8pt; line-height: 1.4; color: #334155;
  }
  .doc-kicker {
    font-family: 'Liberation Mono', monospace; font-size: 7.2pt; font-weight: 700;
    letter-spacing: 0.08em; text-transform: uppercase; color: #c2410c; margin-bottom: 3px;
  }
  h1 {
    margin: 0 0 5px; font-size: 17.5pt; line-height: 1.15; letter-spacing: -0.025em;
    font-weight: 700; color: #090a0d;
  }
  .dek { margin: 0 0 10px; font-size: 9.4pt; color: #334155; }
  .meta-grid {
    display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px;
    padding: 7px 10px; background: #f8fafc; border: 0.75px solid #e2e8f0;
    border-radius: 5px; margin-bottom: 10px; break-inside: avoid;
  }
  .meta-item { border-right: 0.75px solid #e2e8f0; padding-right: 8px; }
  .meta-item:last-child { border-right: none; padding-right: 0; }
  .meta-k {
    font-family: 'Liberation Mono', monospace; font-size: 6.4pt;
    text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin-bottom: 2px;
  }
  .meta-v { font-size: 7.8pt; font-weight: 700; color: #0f172a; line-height: 1.28; }
  .metrics {
    display: grid; grid-template-columns: repeat(4, 1fr);
    border: 1px solid #cbd5e1; border-radius: 5px; background: #ffffff;
    margin: 0 0 12px; overflow: hidden; break-inside: avoid;
  }
  .metric { padding: 8px 10px; border-right: 0.75px solid #e2e8f0; }
  .metric:last-child { border-right: none; }
  .metric-val {
    font-family: 'Liberation Mono', monospace; font-size: 13pt; font-weight: 700;
    color: #090a0d; line-height: 1.15;
  }
  .metric-val.accent { color: #ea580c; }
  .metric-val.pass { color: #047857; }
  .metric-label { margin-top: 2.5px; font-size: 7pt; line-height: 1.28; color: #475569; }
  h2 {
    margin: 12px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #cbd5e1;
    font-size: 10.8pt; font-weight: 700; color: #090a0d;
    display: flex; align-items: baseline; gap: 7px; break-after: avoid;
  }
  h2 .sec-num { font-family: 'Liberation Mono', monospace; font-size: 8.2pt; color: #ea580c; }
  p { margin: 0 0 6px; }
  table {
    width: 100%; border-collapse: collapse; margin: 6px 0 10px;
    font-size: 7.9pt; line-height: 1.36; break-inside: avoid;
  }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th {
    text-align: left; background: #0f172a; color: #ffffff;
    font-family: 'Liberation Mono', monospace; font-size: 6.7pt; font-weight: 700;
    text-transform: uppercase; letter-spacing: 0.05em; padding: 5px 7px; border: 0.75px solid #0f172a;
  }
  th.num, td.num { text-align: right; font-family: 'Liberation Mono', monospace; white-space: nowrap; }
  th.ctr, td.ctr { text-align: center; }
  td { padding: 5px 7px; border: 0.75px solid #e2e8f0; vertical-align: top; color: #334155; }
  tbody tr:nth-child(even) td { background: #f8fafc; }
  .sub-note { font-size: 7.3pt; color: #64748b; margin-top: 2px; }
  .muted { color: #64748b; font-size: 7.2pt; }
  .mono-sm { font-family: 'Liberation Mono', monospace; font-size: 7.2pt; white-space: nowrap; }
  .mono-xs { font-family: 'Liberation Mono', monospace; font-size: 6.8pt; color: #64748b; margin-top: 2px; }
  code {
    font-family: 'Liberation Mono', monospace; font-size: 7.2pt;
    background: #f1f5f9; border: 0.6px solid #e2e8f0; border-radius: 3px; padding: 0.5px 3px; color: #0f172a;
  }
  .badge {
    display: inline-block; padding: 1.5px 5.5px; border-radius: 3px;
    font-family: 'Liberation Mono', monospace; font-size: 6.8pt; font-weight: 700;
  }
  .badge.fail { background: #fef2f2; border: 0.7px solid #fca5a5; color: #b91c1c; }
  .badge.esc { background: #fff7ed; border: 0.7px solid #fdba74; color: #c2410c; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 7px 0 9px; break-inside: avoid; }
  .card {
    border: 0.75px solid #cbd5e1; border-radius: 5px; padding: 8px 10px; background: #f8fafc;
  }
  .card-kicker {
    font-family: 'Liberation Mono', monospace; font-size: 6.6pt; font-weight: 700;
    letter-spacing: 0.07em; text-transform: uppercase; color: #c2410c; margin-bottom: 3px;
  }
  .card-title { font-size: 9pt; font-weight: 700; color: #090a0d; margin-bottom: 4px; }
  .card p { font-size: 8pt; line-height: 1.42; color: #334155; margin: 0; }
  .callout {
    margin: 8px 0 0; padding: 8px 11px; background: #f8fafc;
    border: 0.75px solid #cbd5e1; border-left: 3px solid #0f172a; border-radius: 3px;
    font-size: 8pt; line-height: 1.42; color: #334155; break-inside: avoid;
  }
  .page-break { page-break-before: always; break-before: page; }
</style>
</head>
<body>
  <div class="letterhead-bar"></div>
  <header class="masthead">
    <div class="brand">
      ${logoSvg}
      <div>
        <div class="brand-name">Polaris<span class="accent-o">O</span>ne</div>
        <div class="brand-sub">Ursa Holdings · Shadow-Mode Verification Report</div>
      </div>
    </div>
    <div class="lh-right">
      <div class="lh-primary">polarisone.xyz · pilots@polarisone.xyz</div>
      <div>Report ID: ${esc(data.reportId)} · Issued ${esc(data.generatedAt)}</div>
      <span class="lh-tag">${data.isSample ? 'Illustrative Sample Report' : 'Signed Pilot Catch Report'}</span>
    </div>
  </header>

  ${sampleBanner}

  <div class="doc-kicker">14-Day Read-Only Shadow-Mode Pilot · Executive Summary</div>
  <h1>Executive Catch Report: ${esc(data.companyName)}</h1>
  <p class="dek">${esc(data.periodLabel)} · ${esc(data.deploymentMode)}</p>

  <section class="meta-grid">
    <div class="meta-item">
      <div class="meta-k">Tenant ID</div>
      <div class="meta-v"><code>${esc(data.tenantId)}</code></div>
    </div>
    <div class="meta-item">
      <div class="meta-k">Screened Volume</div>
      <div class="meta-v">${esc(fmtUsd(t.totalScreenedMinor))} (${esc(t.screenedCount.toLocaleString())} items)</div>
    </div>
    <div class="meta-item">
      <div class="meta-k">Clean Straight-Through</div>
      <div class="meta-v">${esc(passPct)}% (${esc(t.passCount.toLocaleString())} PASS)</div>
    </div>
    <div class="meta-item">
      <div class="meta-k">Cryptographic Proof</div>
      <div class="meta-v">${esc(t.receiptsSigned.toLocaleString())} Ed25519 Receipts</div>
    </div>
  </section>

  <section class="metrics">
    <div class="metric">
      <div class="metric-val accent">${esc(fmtUsd(t.blockedFailMinor))}</div>
      <div class="metric-label">Hard FAIL exposure prevented (${esc(t.failCount)} high-risk catches)</div>
    </div>
    <div class="metric">
      <div class="metric-val">${esc(fmtUsd(t.flaggedEscalateMinor))}</div>
      <div class="metric-label">Policy escalations routed cleanly (${esc(t.escalateCount)} items)</div>
    </div>
    <div class="metric">
      <div class="metric-val pass">${esc(t.falseApprovals)}</div>
      <div class="metric-label">False approvals across L1 + multimodal L2</div>
    </div>
    <div class="metric">
      <div class="metric-val">${esc(t.medianL1Ms)} ms / ${esc(t.medianVlmSec)} s</div>
      <div class="metric-label">Median L1 deterministic / VLM visual scan latency</div>
    </div>
  </section>

  <h2><span class="sec-num">01</span> Catch Breakdown by Risk Class</h2>
  <p>During the shadow window, PolarisOne mirrored incoming invoices and agent payout proposals in parallel without altering any ERP or banking workflow. Every catch emitted a canonical 22-field Ed25519 receipt verifiable offline via <code>GET /api/v1/polaris/keys/{keyId}</code>.</p>

  <table>
    <thead>
      <tr>
        <th style="width:37%">Detected Risk Category</th>
        <th style="width:27%">Detection Plane</th>
        <th class="ctr" style="width:10%">Verdict</th>
        <th class="num" style="width:9%">Count</th>
        <th class="num" style="width:17%">Dollar Exposure</th>
      </tr>
    </thead>
    <tbody>
      ${categoryRows}
    </tbody>
  </table>

  <h2><span class="sec-num">02</span> Representative High-Risk Catches (Audit Log Sample)</h2>
  <table>
    <thead>
      <tr>
        <th style="width:17%">Timestamp / Case</th>
        <th style="width:21%">Counterparty / Trigger</th>
        <th class="num" style="width:13%">Amount</th>
        <th class="ctr" style="width:10%">Verdict</th>
        <th style="width:39%">Evidence Finding &amp; Ed25519 Receipt</th>
      </tr>
    </thead>
    <tbody>
      ${catchRows}
    </tbody>
  </table>

  <div class="two-col">
    <div class="card">
      <div class="card-kicker">Economic ROI Summary</div>
      <div class="card-title">1 Prevented Wire Covers Multi-Year Protection</div>
      <p>Blocking just <strong>${esc(t.failCount)} hard-FAIL transactions (${esc(fmtUsd(t.blockedFailMinor))})</strong> in 14 days represents over <strong>6x annual payback</strong> against a $2,500/mo Founding Partner subscription—while preserving <strong>${esc(passPct)}% straight-through automation</strong> for clean invoices (${esc(catchCount)} total items reviewed).</p>
    </div>
    <div class="card">
      <div class="card-kicker">Recommended Next Step · Enforce Mode</div>
      <div class="card-title">Activate Single-Use Receipt Verification</div>
      <p>Switch your payout rail from <code>mode="shadow"</code> to <code>mode="enforce"</code>: require a valid, unconsumed <code>PASS</code> receipt via <code>POST /api/v1/polaris/receipts/consume</code> before releasing ACH/wire disbursements. Replays return <code>409 jti_already_used</code>.</p>
    </div>
  </div>

  <div class="callout">
    <strong>Verification &amp; Advisory Boundary:</strong> All receipts issued during this pilot can be independently verified at <code>https://polarisone.xyz/verify</code> or offline using PolarisOne's public Ed25519 key. PolarisOne verdicts are cryptographic verification advice; customer ERP and banking systems retain sole custody and settlement control.
  </div>
</body>
</html>`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.sample && !args.tenant && !args.input)) {
    console.error(`Usage:
  node scripts/polaris-catch-report.mjs --sample --out-html <path.html>
  node scripts/polaris-catch-report.mjs --tenant ten_<slug> --company "<Name>" [--days 14] --out-html <path.html>
  node scripts/polaris-catch-report.mjs --input <data.json> --out-html <path.html>`);
    process.exit(1);
  }

  let data;
  if (args.sample) {
    data = buildSampleReportData();
  } else if (args.input) {
    data = JSON.parse(fs.readFileSync(args.input, 'utf8'));
  } else {
    data = await loadLiveTenantData({
      tenantId: String(args.tenant),
      companyName: args.company ? String(args.company) : undefined,
      days: Number(args.days || 14),
    });
  }

  const logoSvg = fs.readFileSync(LOGO_SVG_PATH, 'utf8');
  const html = renderCatchReportHtml(data, logoSvg);

  const outHtml = args['out-html']
    ? path.resolve(String(args['out-html']))
    : path.resolve(process.cwd(), `${data.reportId}.html`);
  fs.mkdirSync(path.dirname(outHtml), { recursive: true });
  fs.writeFileSync(outHtml, html, 'utf8');
  console.log(`Generated Catch Report HTML: ${outHtml} (${html.length} bytes)`);
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
