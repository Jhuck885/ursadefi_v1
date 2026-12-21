import { randomBytes } from 'crypto';
import { metric } from '@vercel/functions';
import { DEMO_TENANT_ID, MAX_DEMO_DOCUMENT_BYTES, MAX_PDF_PAGES, TTL_SECONDS } from './demo-public';
import {
  normalizeInvoiceNumber,
  normalizeName,
  normalizePayout,
  readDocument,
  resolvePdfPageCount,
  sameInvoice,
  validateDocumentEnvelope,
  type ExtractedInvoice,
} from './document';
import { base64ToBytes, matchDemoFixtureHash } from './fixtures';
import { sha256Hex } from './hash';
import { consensusFrom, consensusLine, MODEL_PINS_HASH } from './models';
import { formatMinor, formatMoney, overBy, sumLineAmounts } from './money';
import { AI_MODEL_PINS_HASH, verifyPdfWithAiModels } from './pdf-ai';
import { policyHash, type Policy } from './policy';
import { attachSignature } from './receipt';
import type { Runtime } from './runtime';
import { asAsyncStore, type PolarisStore, type Usage } from './store';
import { polarisAdminClient } from './supabase';
import type { CheckStatus, Consensus, HighlightField, InvoiceBody, ProofCheck, Receipt, Verdict } from './types';

const TOP_ALLOW = new Set(['policy_id', 'claim', 'document']);
const CLAIM_ALLOW = new Set([
  'vendor_name',
  'vendor_id',
  'invoice_number',
  'invoice_date',
  'po_number',
  'currency',
  'payout_destination',
  'line_items',
  'total_minor',
]);
const LINE_ALLOW = new Set(['description', 'qty', 'unit_price_minor', 'amount_minor']);
const DOC_ALLOW = new Set(['filename', 'media_type', 'content_base64']);
const OVERRIDE = new Set([
  'approved_vendors',
  'approved_vendor',
  'approved_vendor_id',
  'approved_vendor_name',
  'payout_destination',
  'verified_payout_destination',
  'auto_pay_cap',
  'auto_pay_cap_minor',
  'velocity_cap',
  'velocity_cap_minor_24h',
  'velocity_count_cap_24h',
  'vendor_velocity_cap_minor_24h',
  'vendor_velocity_count_cap_24h',
  'caps',
  'policy',
  'policy_hash',
  'tenant_id',
  'rules_version',
  'verdict',
]);

export class VerifyReject extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'VerifyReject';
    this.status = status;
    this.code = code;
  }
}

export type VerifyOutcome =
  | { kind: 'rejected'; status: number; error: string; message: string }
  | { kind: 'receipt'; receipt: Receipt };

export type VelocityBreach = {
  spend: boolean;
  count: boolean;
  overSpendMinor: number;
  nextTenantSpend: number;
  nextVendorSpend: number;
  nextTenantCount: number;
  nextVendorCount: number;
};

export function velocityBreach(usage: Usage, policy: Policy, amountMinor: number): VelocityBreach {
  const nextTenantSpend = usage.tenantSpend + amountMinor;
  const nextVendorSpend = usage.vendorSpend + amountMinor;
  const nextTenantCount = usage.tenantCount + 1;
  const nextVendorCount = usage.vendorCount + 1;
  const tenantSpendOver = nextTenantSpend > policy.velocity_cap_minor_24h;
  const vendorSpendOver = nextVendorSpend > policy.vendor_velocity_cap_minor_24h;
  const tenantCountOver = nextTenantCount > policy.velocity_count_cap_24h;
  const vendorCountOver = nextVendorCount > policy.vendor_velocity_count_cap_24h;
  return {
    spend: tenantSpendOver || vendorSpendOver,
    count: tenantCountOver || vendorCountOver,
    overSpendMinor: Math.max(
      tenantSpendOver ? nextTenantSpend - policy.velocity_cap_minor_24h : 0,
      vendorSpendOver ? nextVendorSpend - policy.vendor_velocity_cap_minor_24h : 0,
    ),
    nextTenantSpend,
    nextVendorSpend,
    nextTenantCount,
    nextVendorCount,
  };
}

function rid(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString('hex')}`;
}

function assertAllowed(record: Record<string, unknown>, allow: Set<string>, where: string) {
  for (const key of Object.keys(record)) {
    if (allow.has(key)) continue;
    if (OVERRIDE.has(key)) {
      throw new VerifyReject(400, 'policy_override_rejected', `${where}.${key} cannot be set by the caller. The policy is server-bound.`);
    }
    throw new VerifyReject(400, 'invalid_request', `${where}.${key} is not part of the verify request.`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function parseClaim(value: unknown): InvoiceBody {
  if (!isRecord(value)) throw new VerifyReject(400, 'invalid_request', 'claim must be an object.');
  assertAllowed(value, CLAIM_ALLOW, 'claim');
  if (!Array.isArray(value.line_items) || value.line_items.length === 0) {
    throw new VerifyReject(400, 'invalid_request', 'claim.line_items must be a non-empty array.');
  }
  const lineItems = value.line_items.map((item, index) => {
    if (!isRecord(item)) throw new VerifyReject(400, 'invalid_request', `claim.line_items[${index}] must be an object.`);
    assertAllowed(item, LINE_ALLOW, `claim.line_items[${index}]`);
    for (const field of ['qty', 'unit_price_minor', 'amount_minor'] as const) {
      if (typeof item[field] !== 'number' || !Number.isSafeInteger(item[field])) {
        throw new VerifyReject(400, 'invalid_request', `claim.line_items[${index}].${field} must be an integer minor unit.`);
      }
    }
    if (typeof item.description !== 'string' || item.description.trim() === '') {
      throw new VerifyReject(400, 'invalid_request', `claim.line_items[${index}].description is required.`);
    }
    return {
      description: item.description,
      qty: item.qty as number,
      unit_price_minor: item.unit_price_minor as number,
      amount_minor: item.amount_minor as number,
    };
  });
  if (typeof value.total_minor !== 'number' || !Number.isSafeInteger(value.total_minor)) {
    throw new VerifyReject(400, 'invalid_request', 'claim.total_minor must be an integer minor unit.');
  }
  if (typeof value.vendor_name !== 'string' || typeof value.vendor_id !== 'string') {
    throw new VerifyReject(400, 'invalid_request', 'claim.vendor_name and claim.vendor_id are required.');
  }
  if (typeof value.invoice_number !== 'string' || typeof value.invoice_date !== 'string') {
    throw new VerifyReject(400, 'invalid_request', 'claim.invoice_number and claim.invoice_date are required.');
  }
  if (typeof value.currency !== 'string' || typeof value.payout_destination !== 'string') {
    throw new VerifyReject(400, 'invalid_request', 'claim.currency and claim.payout_destination are required.');
  }
  if (!(value.po_number === null || typeof value.po_number === 'string')) {
    throw new VerifyReject(400, 'invalid_request', 'claim.po_number must be a string or null.');
  }
  if (normalizeInvoiceNumber(value.invoice_number) === '') {
    throw new VerifyReject(400, 'invalid_request', 'claim.invoice_number is empty after normalization.');
  }
  return {
    vendor_name: value.vendor_name,
    vendor_id: value.vendor_id,
    invoice_number: value.invoice_number,
    invoice_date: value.invoice_date,
    po_number: value.po_number,
    currency: value.currency,
    payout_destination: value.payout_destination,
    line_items: lineItems,
    total_minor: value.total_minor,
  };
}

function check(partial: ProofCheck): ProofCheck {
  return partial;
}

function emptyChecks(evidence: string): ProofCheck[] {
  const flag = (id: ProofCheck['id'], name: string, layer: ProofCheck['layer']): ProofCheck =>
    check({ id, name, layer, status: 'FLAG', evidence: [evidence] });
  return [
    flag('vendor_payout', 'Vendor & Payout Match', 'L1'),
    flag('po_math', 'PO & Line-Item Math', 'L1'),
    flag('duplicate', 'Duplicate Check', 'L1'),
    flag('spend_cap', 'Spend Cap', 'L1'),
    flag('document_integrity', 'Document Integrity Consensus', 'L2'),
  ];
}

function formatUtc(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

function shortId(value: string): string {
  return value.length <= 16 ? value : `${value.slice(0, 12)}…`;
}

function duplicateScopeLabel(mode: 'demo' | 'tenant'): string {
  if (mode === 'tenant') return 'Postgres idempotency check';
  if (polarisAdminClient()) return 'Postgres session idempotency check (polaris_demo_receipts)';
  return 'Session idempotency check (process-local demo store)';
}

type Draft = {
  verdict: Verdict;
  reasons: string[];
  checks: ProofCheck[];
  consensus: Consensus | null;
  modelPinsHash: string;
  l1Ms: number;
  l2Ms: number | null;
  policy: Policy | null;
  policyId: string;
  storeScope: string;
  mode: 'demo' | 'tenant';
  invoiceHash: string;
  amountMinor: number;
  currency: string;
  duplicate: boolean;
  persist: boolean;
  vendorId: string;
  invoiceNumberNorm: string;
  documentInvoice: InvoiceBody | null;
};

async function seal(runtime: Runtime, store: PolarisStore, draft: Draft, started: number): Promise<Receipt> {
  const nowMs = runtime.now();
  const jti = rid('jti');
  let verdict = draft.verdict;
  let reasons = draft.reasons;
  if (!runtime.signer) {
    verdict = 'ESCALATE';
    reasons = ['Verification could not be signed. Hold payment.'];
  }
  const duplicateRow = draft.checks.find((row) => row.id === 'duplicate');
  const scopeLabel = duplicateScopeLabel(draft.mode);
  if (duplicateRow && duplicateRow.status === 'PASS') {
    duplicateRow.evidence = [
      'No earlier invoice with this vendor and number, or this document.',
      `${scopeLabel} · ${shortId(jti)}`,
    ];
  }

  const buildReceipt = (nextVerdict: Verdict, nextReasons: string[], nextChecks: ProofCheck[]): Receipt => {
    let candidate: Receipt = {
      verdict: nextVerdict,
      verdict_id: rid('vrd'),
      policy_id: draft.policyId,
      policy_hash: draft.policy ? policyHash(draft.policy) : `sha256:${sha256Hex(draft.policyId)}`,
      invoice_hash: draft.invoiceHash,
      tenant_id: draft.policy?.tenant_id ?? '',
      payout_destination: draft.policy?.payout_destination ?? '',
      amount_minor: draft.amountMinor,
      currency: draft.currency,
      jti,
      ttl_seconds: TTL_SECONDS,
      expires_at: new Date(nowMs + TTL_SECONDS * 1000).toISOString(),
      signed_at: new Date(nowMs).toISOString(),
      latency_ms: Math.max(0, Math.round(performance.now() - started)),
      rules_version: draft.policy?.rules_version ?? 'polaris-rules-v1.0.0',
      model_pins_hash: draft.modelPinsHash,
      layers: { l1_ms: draft.l1Ms, l2_ms: draft.l2Ms },
      consensus: draft.consensus,
      checks: nextChecks,
      reasons: nextReasons,
      document_invoice: draft.documentInvoice,
    };
    if (runtime.signer) {
      try {
        candidate = attachSignature(candidate, runtime.signer);
      } catch {
        candidate = { ...candidate, verdict: 'ESCALATE', reasons: ['Verification could not be signed. Hold payment.'] };
        delete candidate.ed25519_signature;
        delete candidate.key_id;
      }
    }
    if (candidate.verdict === 'PASS' && !candidate.ed25519_signature) {
      candidate = { ...candidate, verdict: 'ESCALATE', reasons: ['Verification could not be signed. Hold payment.'] };
    }
    return candidate;
  };

  let receipt = buildReceipt(verdict, reasons, draft.checks);

  if (draft.persist && !draft.duplicate && draft.policy && draft.vendorId && draft.invoiceNumberNorm && receipt.verdict === 'PASS') {
    const outcome = await store.recordPass({
      receipt,
      vendorId: draft.vendorId,
      invoiceNumberNorm: draft.invoiceNumberNorm,
      now: nowMs,
      storeScope: draft.storeScope,
      caps: draft.policy
        ? {
            velocityCapMinor24h: draft.policy.velocity_cap_minor_24h,
            velocityCountCap24h: draft.policy.velocity_count_cap_24h,
            vendorVelocityCapMinor24h: draft.policy.vendor_velocity_cap_minor_24h,
            vendorVelocityCountCap24h: draft.policy.vendor_velocity_count_cap_24h,
          }
        : undefined,
    });
    if (!outcome.ok) {
      if (outcome.velocityExceeded) {
        const nextChecks = draft.checks.map((row) =>
          row.id === 'spend_cap'
            ? { ...row, status: 'FLAG' as const, evidence: ['Rolling 24h velocity cap would be exceeded. Hold payment.'] }
            : row,
        );
        receipt = buildReceipt('ESCALATE', ['Rolling 24h velocity cap would be exceeded. Hold payment.'], nextChecks);
      } else {
      const conflictText = outcome.duplicate
        ? `Already verified · first seen ${formatUtc(outcome.duplicate.firstSeenAt)} · receipt ${shortId(outcome.duplicate.jti)}`
        : 'Already verified for this vendor and invoice number.';
      const nextChecks = draft.checks.map((row) =>
        row.id === 'duplicate' ? { ...row, status: 'FAIL' as const, evidence: [conflictText] } : row,
      );
      receipt = buildReceipt('FAIL', ['Already verified for this vendor and invoice number.'], nextChecks);
      }
      if (receipt.ed25519_signature) {
        await store.saveReceipt({
          receipt,
          vendorId: draft.vendorId,
          invoiceNumberNorm: draft.invoiceNumberNorm,
          storeScope: draft.storeScope,
        }).catch(() => {});
      }
    }
  } else if (receipt.ed25519_signature && draft.policy) {
    await store.saveReceipt({
      receipt,
      vendorId: draft.vendorId,
      invoiceNumberNorm: draft.invoiceNumberNorm,
      storeScope: draft.storeScope,
    }).catch(() => {});
  }

  return receipt;
}

function toPublicBody(extracted: ExtractedInvoice): InvoiceBody {
  return {
    vendor_name: extracted.vendor_name,
    vendor_id: extracted.vendor_id,
    invoice_number: extracted.invoice_number,
    invoice_date: extracted.invoice_date,
    po_number: extracted.po_number,
    currency: extracted.currency,
    payout_destination: extracted.payout_destination,
    line_items: extracted.line_items,
    total_minor: extracted.total_minor,
  };
}

function parseEnvelopeInput(body: unknown) {
  if (!isRecord(body)) throw new VerifyReject(400, 'invalid_json', 'The verify body must be a JSON object.');
  assertAllowed(body, TOP_ALLOW, 'body');
  if (typeof body.policy_id !== 'string' || body.policy_id.trim() === '') {
    throw new VerifyReject(400, 'invalid_request', 'policy_id is required.');
  }
  if (!isRecord(body.document)) throw new VerifyReject(400, 'invalid_request', 'document is required.');
  assertAllowed(body.document, DOC_ALLOW, 'document');
  if (typeof body.document.media_type !== 'string' || typeof body.document.content_base64 !== 'string') {
    throw new VerifyReject(400, 'invalid_request', 'document.media_type and document.content_base64 are required.');
  }
  if (body.document.content_base64.trim() === '') {
    throw new VerifyReject(400, 'invalid_request', 'document bytes are required. A document-verified PASS is not issued without them.');
  }
  const claim = body.claim === undefined ? null : parseClaim(body.claim);
  if (body.document.content_base64.replace(/\s+/g, '').length > 14_000_000) {
    throw new VerifyReject(413, 'file_too_large', 'This PDF is over 10 MB.');
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(body.document.content_base64);
  } catch {
    throw new VerifyReject(400, 'invalid_document', 'document.content_base64 is not valid base64.');
  }
  return {
    policyId: body.policy_id,
    mediaType: body.document.media_type,
    filename: typeof body.document.filename === 'string' ? body.document.filename : undefined,
    claim,
    bytes,
    invoiceHash: `sha256:${sha256Hex(bytes)}`,
  };
}

/**
 * Checks whether a parsed request body resolves to one of the three built-in
 * zero-cost demo fixtures (used by route handlers to skip AI IP rate limiting).
 */
export function isDemoFixtureVerifyRequest(body: unknown): boolean {
  if (!isRecord(body) || !isRecord(body.document)) return false;
  if (body.document.media_type !== 'application/pdf' || typeof body.document.content_base64 !== 'string') {
    return false;
  }
  if (body.document.content_base64.replace(/\s+/g, '').length > 1_000_000) return false;
  try {
    const bytes = base64ToBytes(body.document.content_base64);
    return matchDemoFixtureHash(`sha256:${sha256Hex(bytes)}`) !== null;
  } catch {
    return false;
  }
}

async function decide(args: {
  tenantId: string;
  storeScope: string;
  mode: 'demo' | 'tenant';
  body: unknown;
  runtime: Runtime;
  store: PolarisStore;
}): Promise<{ receipt: Receipt; pipeline: 'ai' | 'fixture' }> {
  const { tenantId, storeScope, mode, body, runtime, store } = args;
  const started = performance.now();
  const parsed = parseEnvelopeInput(body);
  const policy = await runtime.policyLoader(tenantId, parsed.policyId);
  const l1Start = performance.now();

  const hold = async (
    reason: string,
    codeEvidence: string,
    extra?: { consensus?: Consensus | null; pinsHash?: string; l2Ms?: number | null; invoice?: InvoiceBody | null },
  ): Promise<{ receipt: Receipt; pipeline: 'ai' | 'fixture' }> => {
    const l1Ms = Math.max(0, Math.round(performance.now() - l1Start));
    const receipt = await seal(
      runtime,
      store,
      {
        verdict: 'ESCALATE',
        reasons: [reason],
        checks: extra?.consensus
          ? [
              ...emptyChecks(codeEvidence).slice(0, 4),
              check({
                id: 'document_integrity',
                name: 'Document Integrity Consensus',
                layer: 'L2',
                status: 'FLAG',
                evidence: [consensusLine(extra.consensus), ...(extra.consensus.passed ? [] : [codeEvidence])],
              }),
            ]
          : emptyChecks(codeEvidence),
        consensus: extra?.consensus ?? null,
        modelPinsHash: extra?.pinsHash ?? MODEL_PINS_HASH,
        l1Ms,
        l2Ms: extra?.l2Ms ?? null,
        policy,
        policyId: parsed.policyId,
        storeScope,
        mode,
        invoiceHash: parsed.invoiceHash,
        amountMinor: extra?.invoice?.total_minor ?? parsed.claim?.total_minor ?? 0,
        currency: extra?.invoice?.currency ?? parsed.claim?.currency ?? 'USD',
        duplicate: false,
        persist: false,
        vendorId: extra?.invoice?.vendor_id ?? parsed.claim?.vendor_id ?? '',
        invoiceNumberNorm: extra?.invoice
          ? normalizeInvoiceNumber(extra.invoice.invoice_number)
          : parsed.claim
            ? normalizeInvoiceNumber(parsed.claim.invoice_number)
            : '',
        documentInvoice: extra?.invoice ?? null,
      },
      started,
    );
    return { receipt, pipeline: extra?.pinsHash === AI_MODEL_PINS_HASH ? 'ai' : 'fixture' };
  };

  if (!policy) {
    return hold('Policy ID is not on the server. Hold payment.', 'Policy ID was not found for this tenant.');
  }

  const maxBytes = tenantId === DEMO_TENANT_ID ? MAX_DEMO_DOCUMENT_BYTES : undefined;
  const envelope = validateDocumentEnvelope(parsed.mediaType, parsed.bytes, maxBytes ? { maxBytes } : undefined);
  if (!envelope.ok) {
    if (envelope.code === 'file_too_large') {
      throw new VerifyReject(
        413,
        'file_too_large',
        tenantId === DEMO_TENANT_ID ? 'This PDF is over 3 MB.' : 'This PDF is over 10 MB.',
      );
    }
    if (envelope.code === 'unsupported_media_type') {
      throw new VerifyReject(415, 'unsupported_media_type', 'Upload a PDF invoice.');
    }
    if (envelope.code === 'invalid_document') {
      throw new VerifyReject(400, 'invalid_document', 'This file is not a readable PDF invoice.');
    }
    return hold('The PDF exceeds the 10 page limit. Hold payment.', 'Page limit exceeded. No document-verified PASS was issued.');
  }

  if (envelope.kind === 'pdf') {
    const pages = await resolvePdfPageCount(parsed.bytes);
    if (pages === null) {
      return hold(
        'The PDF page count could not be determined. Hold payment.',
        'Page count was indeterminate. No document-verified PASS was issued.',
      );
    }
    if (pages > MAX_PDF_PAGES) {
      return hold('The PDF exceeds the 10 page limit. Hold payment.', 'Page limit exceeded. No document-verified PASS was issued.');
    }
  }

  // Short-circuit identical byte-hash duplicates before calling paid Layer 2 models.
  const preHashDuplicate = await store.findDuplicateByHash(storeScope, parsed.invoiceHash);
  if (preHashDuplicate) {
    const l1Ms = Math.max(0, Math.round(performance.now() - l1Start));
    const checks: ProofCheck[] = [
      check({ id: 'vendor_payout', name: 'Vendor & Payout Match', layer: 'L1', status: 'SKIPPED', evidence: ['Skipped: duplicate document hash.'] }),
      check({ id: 'po_math', name: 'PO & Line-Item Math', layer: 'L1', status: 'SKIPPED', evidence: ['Skipped: duplicate document hash.'] }),
      check({
        id: 'duplicate',
        name: 'Duplicate Check',
        layer: 'L1',
        status: 'FAIL',
        evidence: [`Already verified · first seen ${formatUtc(preHashDuplicate.firstSeenAt)} · receipt ${shortId(preHashDuplicate.jti)}`],
      }),
      check({ id: 'spend_cap', name: 'Spend Cap', layer: 'L1', status: 'SKIPPED', evidence: ['Skipped: duplicate document hash.'] }),
      check({ id: 'document_integrity', name: 'Document Integrity Consensus', layer: 'L2', status: 'SKIPPED', evidence: ['Not run: Layer 1 failed.'] }),
    ];
    const receipt = await seal(
      runtime,
      store,
      {
        verdict: 'FAIL',
        reasons: ['Already verified for this vendor and invoice number.'],
        checks,
        consensus: null,
        modelPinsHash: MODEL_PINS_HASH,
        l1Ms,
        l2Ms: null,
        policy,
        policyId: policy.policy_id,
        storeScope,
        mode,
        invoiceHash: parsed.invoiceHash,
        amountMinor: parsed.claim?.total_minor ?? 0,
        currency: parsed.claim?.currency ?? policy.currency,
        duplicate: true,
        persist: false,
        vendorId: preHashDuplicate.vendorId,
        invoiceNumberNorm: preHashDuplicate.invoiceNumberNorm,
        documentInvoice: null,
      },
      started,
    );
    return { receipt, pipeline: 'fixture' };
  }

  const isFixture =
    runtime.hasCustomModels ||
    envelope.kind === 'polaris_json' ||
    (tenantId === DEMO_TENANT_ID && matchDemoFixtureHash(parsed.invoiceHash) !== null);

  if (!isFixture && parsed.claim) {
    const claimVendorOk =
      parsed.claim.vendor_id === policy.vendor_id &&
      normalizeName(parsed.claim.vendor_name) === normalizeName(policy.vendor_name);
    const claimPayoutOk = normalizePayout(parsed.claim.payout_destination) === normalizePayout(policy.payout_destination);
    const claimMath = sumLineAmounts(parsed.claim.line_items);
    const claimMathFail = !claimMath.ok || claimMath.total !== parsed.claim.total_minor;
    const claimCurrencyFail = parsed.claim.currency.toUpperCase() !== policy.currency.toUpperCase();
    const claimDup = await store.findDuplicate(
      storeScope,
      parsed.claim.vendor_id,
      normalizeInvoiceNumber(parsed.claim.invoice_number),
      parsed.invoiceHash,
    );
    if (!claimVendorOk || !claimPayoutOk || claimMathFail || claimCurrencyFail || claimDup) {
      const l1Ms = Math.max(0, Math.round(performance.now() - l1Start));
      const checks: ProofCheck[] = [
        check({
          id: 'vendor_payout',
          name: 'Vendor & Payout Match',
          layer: 'L1',
          status: !claimVendorOk || !claimPayoutOk ? 'FAIL' : 'PASS',
          evidence: !claimVendorOk
            ? [`Expected ${policy.vendor_name}`, `Found ${parsed.claim.vendor_name}`]
            : !claimPayoutOk
              ? [`Expected ${policy.payout_destination}`, `Found ${parsed.claim.payout_destination}`]
              : ['Vendor and payout match policy.'],
        }),
        check({
          id: 'po_math',
          name: 'PO & Line-Item Math',
          layer: 'L1',
          status: claimMathFail || claimCurrencyFail ? 'FAIL' : 'PASS',
          evidence: claimMathFail
            ? ['Line amounts do not add up to the invoice total.']
            : claimCurrencyFail
              ? [`Currency ${policy.currency} is required.`, `Found ${parsed.claim.currency}`]
              : ['Claim line math matches the invoice total.'],
        }),
        check({
          id: 'duplicate',
          name: 'Duplicate Check',
          layer: 'L1',
          status: claimDup ? 'FAIL' : 'PASS',
          evidence: claimDup
            ? [`Already verified · first seen ${formatUtc(claimDup.firstSeenAt)} · receipt ${shortId(claimDup.jti)}`]
            : ['No earlier invoice with this vendor and number, or this document.'],
        }),
        check({ id: 'spend_cap', name: 'Spend Cap', layer: 'L1', status: 'SKIPPED', evidence: ['Skipped: Layer 1 failed.'] }),
        check({
          id: 'document_integrity',
          name: 'Document Integrity Consensus',
          layer: 'L2',
          status: 'SKIPPED',
          evidence: ['Not run: Layer 1 failed.'],
        }),
      ];
      const reasons = claimDup
        ? ['Already verified for this vendor and invoice number.']
        : !claimPayoutOk && claimVendorOk
          ? ['Payout destination differs from the verified destination.']
          : !claimVendorOk
            ? ['Vendor does not match the buyer policy.']
            : ['A deterministic check failed.'];
      const receipt = await seal(
        runtime,
        store,
        {
          verdict: 'FAIL',
          reasons,
          checks,
          consensus: null,
          modelPinsHash: MODEL_PINS_HASH,
          l1Ms,
          l2Ms: null,
          policy,
          policyId: policy.policy_id,
          storeScope,
          mode,
          invoiceHash: parsed.invoiceHash,
          amountMinor: parsed.claim.total_minor,
          currency: parsed.claim.currency,
          duplicate: !!claimDup,
          persist: false,
          vendorId: parsed.claim.vendor_id,
          invoiceNumberNorm: normalizeInvoiceNumber(parsed.claim.invoice_number),
          documentInvoice: parsed.claim,
        },
        started,
      );
      return { receipt, pipeline: 'fixture' };
    }
  }

  let extracted: ExtractedInvoice;
  let canonicalText = '';
  let precomputedAi: Awaited<ReturnType<typeof verifyPdfWithAiModels>> | null = null;
  let l2AiMs: number | null = null;

  if (isFixture) {
    const read = readDocument(parsed.mediaType, parsed.bytes);
    if (!read.ok) {
      return hold('The invoice could not be read. Hold payment.', 'No structured invoice could be read from the document bytes.');
    }
    extracted = read.extracted;
    canonicalText = read.canonical;
  } else {
    const l2Start = performance.now();
    precomputedAi = await verifyPdfWithAiModels({
      bytes: parsed.bytes,
      filename: parsed.filename,
      policy,
      runner: runtime.aiRunner,
    });
    l2AiMs = Math.max(0, Math.round(performance.now() - l2Start));
    if (!precomputedAi.extracted) {
      const reason = precomputedAi.disagreementReason ?? precomputedAi.modelReasons[0] ?? 'The invoice could not be verified across all 3 models.';
      return hold(reason, reason, {
        consensus: precomputedAi.consensus,
        pinsHash: precomputedAi.modelPinsHash,
        l2Ms: l2AiMs,
      });
    }
    extracted = precomputedAi.extracted;
  }

  const parityOk = parsed.claim === null ? true : sameInvoice(extracted, parsed.claim);
  const usage = await store.usage(storeScope, extracted.vendor_id, runtime.now());
  const breach = velocityBreach(usage, policy, extracted.total_minor);
  const perInvoiceOver = overBy(extracted.total_minor, policy.auto_pay_cap_minor);

  const vendorOk =
    extracted.vendor_id === policy.vendor_id && normalizeName(extracted.vendor_name) === normalizeName(policy.vendor_name);
  const payoutOk = normalizePayout(extracted.payout_destination) === normalizePayout(policy.payout_destination);
  let vendorStatus: CheckStatus = 'PASS';
  let vendorHighlight: HighlightField | undefined;
  let vendorEvidence = ['Vendor and payout match policy.'];
  if (!vendorOk) {
    vendorStatus = 'FAIL';
    vendorHighlight = 'vendor_name';
    vendorEvidence = [`Expected ${policy.vendor_name}`, `Found ${extracted.vendor_name}`];
  } else if (!payoutOk) {
    vendorStatus = 'FAIL';
    vendorHighlight = 'payout_destination';
    vendorEvidence = [`Expected ${policy.payout_destination}`, `Found ${extracted.payout_destination}`];
  }

  const math = sumLineAmounts(extracted.line_items);
  let poStatus: CheckStatus = 'PASS';
  let poHighlight: HighlightField | undefined;
  let poEvidence = [
    `${policy.po_number ?? 'No PO required'} · ${extracted.line_items.length} lines · total ${formatMoney(extracted.total_minor, extracted.currency)} = PO amount`,
  ];
  if (!math.ok || math.total !== extracted.total_minor) {
    poStatus = 'FAIL';
    poHighlight = 'total_minor';
    poEvidence = ['Line amounts do not add up to the invoice total.'];
  } else if (extracted.currency.toUpperCase() !== policy.currency.toUpperCase()) {
    poStatus = 'FAIL';
    poHighlight = 'currency';
    poEvidence = [`Currency ${policy.currency} is required.`, `Found ${extracted.currency}`];
  } else if (policy.require_po && !extracted.po_number) {
    poStatus = 'FLAG';
    poHighlight = 'po_number';
    poEvidence = [`No PO matched · ${extracted.line_items.length} lines · total ${formatMoney(extracted.total_minor, extracted.currency)}`];
  } else if (policy.po_number && extracted.po_number !== policy.po_number) {
    poStatus = 'FLAG';
    poHighlight = 'po_number';
    poEvidence = [`Expected ${policy.po_number}`, `Found ${extracted.po_number ?? 'none'}`];
  } else if (extracted.total_minor !== policy.po_amount_minor) {
    poStatus = 'FLAG';
    poHighlight = 'total_minor';
    poEvidence = [
      `PO ${extracted.po_number ?? 'none'} · ${extracted.line_items.length} lines · total ${formatMoney(extracted.total_minor, extracted.currency)}`,
      `PO amount is ${formatMoney(policy.po_amount_minor, policy.currency)}`,
    ];
  }

  const invoiceNumberNorm = normalizeInvoiceNumber(extracted.invoice_number);
  const duplicateHit = await store.findDuplicate(storeScope, extracted.vendor_id, invoiceNumberNorm, parsed.invoiceHash);
  const scopeLabel = duplicateScopeLabel(mode);
  const duplicateEvidence = duplicateHit
    ? [`Already verified · first seen ${formatUtc(duplicateHit.firstSeenAt)} · receipt ${shortId(duplicateHit.jti)}`]
    : ['No earlier invoice with this vendor and number, or this document.', scopeLabel];

  const spendFlag = perInvoiceOver > 0 || breach.spend || breach.count;
  const capLine =
    perInvoiceOver > 0
      ? `Invoice ${formatMoney(extracted.total_minor, extracted.currency)} · auto-pay cap ${formatMoney(policy.auto_pay_cap_minor, policy.currency)} · over by ${formatMinor(perInvoiceOver)}`
      : `Invoice ${formatMoney(extracted.total_minor, extracted.currency)} · auto-pay cap ${formatMoney(policy.auto_pay_cap_minor, policy.currency)} · within cap`;
  const rollingLine = `24h rolling ${formatMinor(usage.tenantSpend)} → ${formatMinor(breach.nextTenantSpend)} / ${formatMinor(policy.velocity_cap_minor_24h)} ${policy.currency}${
    breach.spend ? ` · over by ${formatMinor(breach.overSpendMinor)}` : ''
  }`;
  const spendEvidence = [capLine, rollingLine];
  if (breach.spend && breach.nextVendorSpend > policy.vendor_velocity_cap_minor_24h) {
    spendEvidence.push(
      `24h vendor rolling ${formatMoney(breach.nextVendorSpend, policy.currency)} / ${formatMoney(policy.vendor_velocity_cap_minor_24h, policy.currency)}`,
    );
  }
  if (breach.count) {
    spendEvidence.push(`24h count ${breach.nextTenantCount} / ${policy.velocity_count_cap_24h}`);
  }

  const checks: ProofCheck[] = [
    check({
      id: 'vendor_payout',
      name: 'Vendor & Payout Match',
      layer: 'L1',
      status: vendorStatus,
      evidence: vendorEvidence,
      highlight: vendorHighlight,
    }),
    check({
      id: 'po_math',
      name: 'PO & Line-Item Math',
      layer: 'L1',
      status: poStatus,
      evidence: poEvidence,
      highlight: poHighlight,
    }),
    check({
      id: 'duplicate',
      name: 'Duplicate Check',
      layer: 'L1',
      status: duplicateHit ? 'FAIL' : 'PASS',
      evidence: duplicateEvidence,
    }),
    check({
      id: 'spend_cap',
      name: 'Spend Cap',
      layer: 'L1',
      status: spendFlag ? 'FLAG' : 'PASS',
      evidence: spendEvidence,
      highlight: perInvoiceOver > 0 ? 'total_minor' : undefined,
    }),
  ];

  const hardFail = checks.some((row) => row.status === 'FAIL');
  const l1Ms = Math.max(0, Math.round(performance.now() - l1Start - (l2AiMs ?? 0)));
  let consensus: Consensus | null = precomputedAi ? precomputedAi.consensus : null;
  let l2Ms: number | null = l2AiMs;
  const pinsHash = precomputedAi ? precomputedAi.modelPinsHash : MODEL_PINS_HASH;

  if (hardFail && !precomputedAi) {
    checks.push(
      check({
        id: 'document_integrity',
        name: 'Document Integrity Consensus',
        layer: 'L2',
        status: 'SKIPPED',
        evidence: ['Not run: Layer 1 failed.'],
      }),
    );
  } else if (!precomputedAi) {
    const l2Start = performance.now();
    try {
      const votes = runtime.models({ extracted, canonical: canonicalText });
      consensus = consensusFrom(votes);
    } catch {
      consensus = { affirmations: 0, required: 3, passed: false, votes: [] };
    }
    l2Ms = Math.max(0, Math.round(performance.now() - l2Start));
    const screenPassed = !!consensus?.passed && parityOk;
    const evidence = parityOk
      ? [consensusLine(consensus!)]
      : ['Extracted invoice does not match the claim.', consensusLine({ ...consensus!, passed: false })];
    checks.push(
      check({
        id: 'document_integrity',
        name: 'Document Integrity Consensus',
        layer: 'L2',
        status: screenPassed ? 'PASS' : 'FLAG',
        evidence,
      }),
    );
  } else {
    const screenPassed = precomputedAi.consensus.passed && parityOk;
    const evidence = [consensusLine(precomputedAi.consensus)];
    if (!parityOk) evidence.unshift('Extracted invoice does not match the claim.');
    if (precomputedAi.disagreementReason) evidence.push(precomputedAi.disagreementReason);
    for (const reason of precomputedAi.modelReasons.slice(0, 2)) {
      if (!evidence.includes(reason)) evidence.push(reason);
    }
    checks.push(
      check({
        id: 'document_integrity',
        name: 'Document Integrity Consensus',
        layer: 'L2',
        status: screenPassed ? 'PASS' : 'FLAG',
        evidence,
      }),
    );
  }

  const allThreeAiFail = Boolean(
    precomputedAi && precomputedAi.votes.every((vote) => vote.vote === 'FAIL'),
  );
  const screen = checks.find((row) => row.id === 'document_integrity');
  let verdict: Verdict = 'PASS';
  let reasons = ['All checks passed.'];
  if (hardFail || allThreeAiFail) {
    verdict = 'FAIL';
    if (duplicateHit) reasons = ['Already verified for this vendor and invoice number.'];
    else if (!payoutOk && vendorOk) reasons = ['Payout destination differs from the verified destination.'];
    else if (!vendorOk) reasons = ['Vendor does not match the buyer policy.'];
    else if (allThreeAiFail) reasons = [precomputedAi?.modelReasons[0] ?? 'Document failed verification across all 3 models.'];
    else reasons = [poEvidence[0] ?? 'A deterministic check failed.'];
  } else if (!parityOk || screen?.status !== 'PASS' || spendFlag || poStatus === 'FLAG') {
    verdict = 'ESCALATE';
    if (!parityOk) reasons = ['Extracted invoice does not match the claim. Hold payment.'];
    else if (precomputedAi?.disagreementReason) reasons = [precomputedAi.disagreementReason];
    else if (spendFlag && perInvoiceOver > 0 && !extracted.po_number) {
      reasons = ['Total is above the auto-pay spend cap and no PO is matched.'];
    } else if (spendFlag && perInvoiceOver > 0) reasons = ['Total is above the auto-pay spend cap.'];
    else if (breach.spend || breach.count) reasons = ['Rolling 24h velocity cap would be exceeded. Hold payment.'];
    else if (poStatus === 'FLAG' && policy.require_po && !extracted.po_number) reasons = ['No PO is matched. Hold payment.'];
    else if (poStatus === 'FLAG' && policy.po_number && extracted.po_number !== policy.po_number) {
      reasons = ['PO number does not match the buyer policy. Hold payment.'];
    } else if (poStatus === 'FLAG') reasons = ['Invoice total does not match the PO amount. Hold payment.'];
    else if (!extracted.po_number) reasons = ['No PO is matched. Hold payment.'];
    else reasons = ['Document screen did not reach 3-of-3 agreement. Hold payment.'];
  }

  const receipt = await seal(
    runtime,
    store,
    {
      verdict,
      reasons,
      checks,
      consensus,
      modelPinsHash: pinsHash,
      l1Ms,
      l2Ms,
      policy,
      policyId: policy.policy_id,
      storeScope,
      mode,
      invoiceHash: parsed.invoiceHash,
      amountMinor: extracted.total_minor,
      currency: extracted.currency,
      duplicate: !!duplicateHit,
      persist: true,
      vendorId: extracted.vendor_id,
      invoiceNumberNorm,
      documentInvoice: toPublicBody(extracted),
    },
    started,
  );

  return { receipt, pipeline: precomputedAi ? 'ai' : 'fixture' };
}

function backstop(runtime: Runtime): Receipt {
  const nowMs = runtime.now();
  const receipt: Receipt = {
    verdict: 'ESCALATE',
    verdict_id: rid('vrd'),
    policy_id: '',
    policy_hash: `sha256:${sha256Hex('unhandled')}`,
    invoice_hash: `sha256:${sha256Hex('unhandled')}`,
    tenant_id: '',
    payout_destination: '',
    amount_minor: 0,
    currency: 'USD',
    jti: rid('jti'),
    ttl_seconds: TTL_SECONDS,
    expires_at: new Date(nowMs + TTL_SECONDS * 1000).toISOString(),
    signed_at: new Date(nowMs).toISOString(),
    latency_ms: 0,
    rules_version: 'polaris-rules-v1.0.0',
    model_pins_hash: MODEL_PINS_HASH,
    layers: { l1_ms: 0, l2_ms: null },
    consensus: null,
    checks: emptyChecks('Verification did not complete.'),
    reasons: ['Verification did not complete. Hold payment.'],
    document_invoice: null,
  };
  if (!runtime.signer) return receipt;
  try {
    return attachSignature(receipt, runtime.signer);
  } catch {
    return receipt;
  }
}

export async function verifyInvoice(args: {
  tenantId: string;
  storeScope?: string;
  mode?: 'demo' | 'tenant';
  body: unknown;
  runtime: Runtime;
  store?: PolarisStore;
}): Promise<VerifyOutcome> {
  const mode = args.mode ?? (args.tenantId === DEMO_TENANT_ID ? 'demo' : 'tenant');
  const store = args.store ?? asAsyncStore(args.runtime.store);
  try {
    const { receipt, pipeline } = await decide({
      tenantId: args.tenantId,
      storeScope: args.storeScope ?? args.tenantId,
      mode,
      body: args.body,
      runtime: args.runtime,
      store,
    });
    metric('polaris.verify', 1, { verdict: receipt.verdict, pipeline, mode });
    metric('polaris.verify.duration_ms', receipt.latency_ms, { pipeline, mode });
    return { kind: 'receipt', receipt };
  } catch (error) {
    if (error instanceof VerifyReject) {
      metric('polaris.verify', 1, { verdict: 'REJECTED', pipeline: 'validation', mode });
      return { kind: 'rejected', status: error.status, error: error.code, message: error.message };
    }
    metric('polaris.verify', 1, { verdict: 'ESCALATE', pipeline: 'error', mode });
    return { kind: 'receipt', receipt: backstop(args.runtime) };
  }
}
