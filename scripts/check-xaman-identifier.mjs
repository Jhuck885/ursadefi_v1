#!/usr/bin/env node
/**
 * Pre-merge check for the platform-fee dedupe (one Xaman request per invoice).
 * It confirms three behaviours of the live Xaman API that pay-fee relies on:
 *   1. A second payload with the same custom_meta.identifier is rejected.
 *   2. GET payload/ci/<identifier> returns the first payload.
 *   3. An unknown identifier fails with "Error code 404" (the only error pay-fee treats as "none").
 * It creates unsigned, never-submitted payloads (1-drop Payment, submit:false, 1-min expiry),
 * cancels whatever it created, and prints a redacted block for the PR.
 *
 * Needs env: XUMM_API_KEY, XUMM_API_SECRET, PLATFORM_FEE_RECEIVER. They are never printed.
 * Usage: node scripts/check-xaman-identifier.mjs
 */
import xummSdk from 'xumm-sdk';

const { XummSdk } = xummSdk;
const key = process.env.XUMM_API_KEY;
const secret = process.env.XUMM_API_SECRET;
const receiver = process.env.PLATFORM_FEE_RECEIVER;
if (!key || !secret || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(receiver || '')) {
  console.error('Set XUMM_API_KEY, XUMM_API_SECRET and PLATFORM_FEE_RECEIVER (classic r-address) in the environment.');
  process.exit(2);
}

const redact = (v) => {
  let s = typeof v === 'string' ? v : JSON.stringify(v);
  for (const x of [key, secret]) if (x) s = s.split(x).join('[redacted]');
  return s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (u) => `${u.slice(0, 8)}…`);
};
const shape = (v) => (v && typeof v === 'object' ? Object.keys(v).sort().join(',') : String(v));
const short = (u) => (u ? `${String(u).slice(0, 8)}…` : 'none');

const sdk = new XummSdk(key, secret);
const identifier = `ursadefi-dupcheck-${Date.now()}`; // 31 chars, within Xaman's 40
const body = {
  txjson: { TransactionType: 'Payment', Destination: receiver, Amount: '1' },
  options: { submit: false, expire: 1 },
  custom_meta: { identifier, instruction: 'UrsaDeFi pre-merge check. Do not sign.' },
};

const created = [];
const out = { identifier };
try {
  // 1. First create must succeed.
  const first = await sdk.payload.create(body, true);
  if (first?.uuid) created.push(first.uuid);
  out.firstCreate = first?.uuid ? `ok (uuid ${short(first.uuid)})` : `FAILED shape=${shape(first)}`;

  // 2. Second create with the same identifier must fail.
  try {
    const second = await sdk.payload.create(body, true);
    if (second?.uuid) created.push(second.uuid);
    out.secondCreate = second?.uuid ? `CREATED (uuid ${short(second.uuid)}) -> dedupe assumption FAILS` : `null, shape=${shape(second)}`;
    out.secondRejected = !second?.uuid;
  } catch (e) {
    out.secondCreate = `threw: ${redact(e?.message ?? e)}`;
    out.secondRejected = true;
  }
  // Raw response shape without throwing, for the record.
  try {
    const raw = await sdk.payload.create(body, false);
    if (raw?.uuid) created.push(raw.uuid);
    out.secondCreateRaw = raw === null ? 'null (SDK hides error body when returnErrors=false)' : `shape=${shape(raw)}`;
  } catch (e) {
    out.secondCreateRaw = `threw: ${redact(e?.message ?? e)}`;
  }

  // 3. Lookup by identifier returns the first payload.
  try {
    const got = await sdk.payload.get(`ci/${identifier}`, true);
    out.lookupByIdentifier = got?.meta?.uuid === first?.uuid && got?.custom_meta?.identifier === identifier
      ? `ok (same uuid ${short(got.meta.uuid)})`
      : `MISMATCH got uuid ${short(got?.meta?.uuid)} identifier=${got?.custom_meta?.identifier}`;
    out.lookupOk = got?.meta?.uuid === first?.uuid;
    out.lookupHasExpiresAt = Boolean(got?.payload?.expires_at);
  } catch (e) {
    out.lookupByIdentifier = `threw: ${redact(e?.message ?? e)}`;
    out.lookupOk = false;
  }

  // 4. Unknown identifier: pay-fee only treats /^Error code 404\b/ as "not found".
  try {
    const none = await sdk.payload.get(`ci/${identifier}-none`, true);
    out.unknownIdentifier = `returned shape=${shape(none)}`;
    out.notFoundOk = false;
  } catch (e) {
    const m = String(e?.message ?? '');
    out.unknownIdentifier = `threw: ${redact(m)}`;
    out.notFoundOk = /^Error code 404\b/.test(m);
  }
} catch (e) {
  out.error = redact(e?.message ?? e);
} finally {
  // 5. Cancel everything this script created.
  out.cancel = [];
  for (const uuid of created) {
    try {
      const r = await sdk.payload.cancel(uuid);
      out.cancel.push(`${short(uuid)}: cancelled=${r?.result?.cancelled} reason=${r?.result?.reason}`);
    } catch (e) {
      out.cancel.push(`${short(uuid)}: threw ${redact(e?.message ?? e)}`);
    }
  }
}

const pass = Boolean(out.secondRejected && out.lookupOk && out.notFoundOk && !out.error);
console.log([
  '```',
  `Xaman identifier check (${new Date().toISOString()})`,
  `identifier:          ${out.identifier}`,
  `first create:        ${out.firstCreate ?? 'not run'}`,
  `second create:       ${out.secondCreate ?? 'not run'}`,
  `second create (raw): ${out.secondCreateRaw ?? 'not run'}`,
  `get ci/<id>:         ${out.lookupByIdentifier ?? 'not run'}${out.lookupHasExpiresAt === false ? ' (no payload.expires_at!)' : ''}`,
  `get unknown ci:      ${out.unknownIdentifier ?? 'not run'}`,
  `cancel:              ${out.cancel.join('; ') || 'nothing created'}`,
  ...(out.error ? [`error:               ${out.error}`] : []),
  `RESULT:              ${pass ? 'PASS' : 'FAIL'}`,
  '```',
].join('\n'));
process.exit(pass ? 0 : 1);
