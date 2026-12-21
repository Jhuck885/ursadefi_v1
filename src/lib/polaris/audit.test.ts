import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';

vi.mock('server-only', () => ({}));

import { POST as postVerify } from '@/app/api/v1/polaris/verify/route';
import { GET as getAgentCard } from '@/app/api/v1/polaris/agent-card/route';
import { POLARIS_AGENT_CARD } from './agent-card';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY, MAX_DEMO_DOCUMENT_BYTES, SIGNING_KEY_ID } from './demo-public';
import { resolvePdfPageCount } from './document';
import { bytesToBase64, scenarioRequest } from './fixtures';
import { AI_MODEL_PINS, type AiExtraction } from './pdf-ai';
import { DEMO_POLICY } from './policy';
import { resetPolarisDemo, runtimeForTenant } from './runtime';
import { signerFromSeed, verifyReceiptSignature, verifyReceiptWithSigner } from './receipt';
import { DEFAULT_PRODUCTION_KEY_ID, DEMO_SIGNING_SEED, publicKeyForId, resolveSignerForTenant } from './signing';
import { createDemoPostgresStore, createPostgresStore } from './store';
import { verifyInvoice } from './verify';
import type { Receipt } from './types';

function plainPdfBase64(text = 'Helios Components INV-2099'): string {
  const raw = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R >> endobj\n(${text})\n%%EOF`;
  return bytesToBase64(new TextEncoder().encode(raw));
}

function cleanExtraction(overrides?: Partial<AiExtraction>): AiExtraction {
  return {
    is_invoice: true,
    document_type: 'invoice',
    vendor_name: 'Helios Components',
    invoice_number: 'INV-2099',
    invoice_date: '2026-12-18',
    po_number: 'PO-10482',
    currency: 'USD',
    payout_destination: 'ACH ****4821',
    line_items: [
      { description: 'Industrial filters', qty: 2, unit_price_minor: 84000, amount_minor: 168000 },
      { description: 'Seal kits', qty: 4, unit_price_minor: 40000, amount_minor: 160000 },
      { description: 'Freight', qty: 1, unit_price_minor: 100000, amount_minor: 100000 },
    ],
    total_minor: 428000,
    truncated_or_unreadable: false,
    anomalies: [],
    vote: 'CLEAN',
    reason: 'Legible commercial invoice with consistent line math.',
    ...overrides,
  };
}

const ENV_KEYS = ['POLARIS_SIGNING_SEED', 'POLARIS_API_KEYS', 'POLARIS_SIGNING_KEY_ID'] as const;
const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  resetPolarisDemo({ seedVelocity: true });
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.restoreAllMocks();
});

describe('audit blockers', () => {
  it('escalates missing required PO and PO mismatches instead of PASS', async () => {
    const missingPo = scenarioRequest('clean');
    missingPo.claim = { ...missingPo.claim, po_number: null };
    const runtime = resetPolarisDemo({
      seedVelocity: false,
      models: undefined,
    });
    const jsonBody = {
      policy_id: DEMO_POLICY_ID,
      document: {
        media_type: 'application/vnd.polaris.invoice+json',
        content_base64: bytesToBase64(new TextEncoder().encode(JSON.stringify({ ...missingPo.claim, vendor_id: 'ven_helios' }))),
      },
    };
    const missing = await verifyInvoice({ tenantId: 'ten_demo', body: jsonBody, runtime });
    expect(missing.kind).toBe('receipt');
    if (missing.kind !== 'receipt') return;
    expect(missing.receipt.verdict).toBe('ESCALATE');
    expect(missing.receipt.verdict).not.toBe('PASS');
    expect(missing.receipt.checks.find((row) => row.id === 'po_math')?.status).toBe('FLAG');

    const mismatchDoc = {
      policy_id: DEMO_POLICY_ID,
      document: {
        media_type: 'application/vnd.polaris.invoice+json',
        content_base64: bytesToBase64(
          new TextEncoder().encode(JSON.stringify({ ...scenarioRequest('clean').claim, po_number: 'PO-99999' })),
        ),
      },
    };
    const mismatch = await verifyInvoice({ tenantId: 'ten_demo', body: mismatchDoc, runtime: resetPolarisDemo({ seedVelocity: false }) });
    expect(mismatch.kind === 'receipt' && mismatch.receipt.verdict).toBe('ESCALATE');
  });

  it('fails closed to ESCALATE when PDF page count is indeterminate', async () => {
    const opaque = new TextEncoder().encode('%PDF-1.4\n1 0 obj << /Type /ObjStm /N 3 >>\nstream\nxxxx\nendstream\nendobj\n%%EOF');
    expect(await resolvePdfPageCount(opaque)).toBeNull();
    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: { media_type: 'application/pdf', content_base64: bytesToBase64(opaque) },
      },
      runtime: resetPolarisDemo({ seedVelocity: false }),
    });
    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.verdict).toBe('ESCALATE');
    expect(outcome.receipt.reasons[0]).toMatch(/page count/i);
  });

  it('fails closed to ESCALATE when models disagree on invoice_date or line_items', async () => {
    const dateRuntime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async ({ model }) =>
        model === AI_MODEL_PINS[1].pin ? cleanExtraction({ invoice_date: '2026-01-01' }) : cleanExtraction(),
    });
    const dateOutcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: { media_type: 'application/pdf', content_base64: plainPdfBase64('date-mismatch') },
      },
      runtime: dateRuntime,
    });
    expect(dateOutcome.kind === 'receipt' && dateOutcome.receipt.verdict).toBe('ESCALATE');
    if (dateOutcome.kind === 'receipt') {
      expect(dateOutcome.receipt.document_invoice).toBeNull();
      expect(dateOutcome.receipt.reasons[0]).toMatch(/invoice date/i);
    }

    const lineRuntime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async ({ model }) =>
        model === AI_MODEL_PINS[2].pin
          ? cleanExtraction({
              line_items: [{ description: 'Different line', qty: 1, unit_price_minor: 428000, amount_minor: 428000 }],
            })
          : cleanExtraction(),
    });
    const lineOutcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: { media_type: 'application/pdf', content_base64: plainPdfBase64('line-mismatch') },
      },
      runtime: lineRuntime,
    });
    expect(lineOutcome.kind === 'receipt' && lineOutcome.receipt.verdict).toBe('ESCALATE');
    if (lineOutcome.kind === 'receipt') expect(lineOutcome.receipt.reasons[0]).toMatch(/line items/i);
  });

  it('short-circuits Layer 1 claim FAILs before paid Layer 2 AI Gateway calls', async () => {
    let aiCalls = 0;
    const runtime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async () => {
        aiCalls += 1;
        return cleanExtraction();
      },
    });
    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        claim: { ...scenarioRequest('altered').claim, invoice_number: 'INV-2099' },
        document: { media_type: 'application/pdf', content_base64: plainPdfBase64('l1-first') },
      },
      runtime,
    });
    expect(aiCalls).toBe(0);
    expect(outcome.kind === 'receipt' && outcome.receipt.verdict).toBe('FAIL');
    if (outcome.kind === 'receipt') {
      expect(outcome.receipt.checks.find((row) => row.id === 'document_integrity')?.status).toBe('SKIPPED');
    }
  });

  it('rejects demo PDFs over 3 MB and keeps tenant signing fail-closed without a seed', async () => {
    const oversized = new Uint8Array(MAX_DEMO_DOCUMENT_BYTES + 10);
    oversized.set(new TextEncoder().encode('%PDF-1.4'), 0);
    const demo = await postVerify(
      new Request('http://localhost/api/v1/polaris/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          policy_id: DEMO_POLICY_ID,
          document: { media_type: 'application/pdf', content_base64: bytesToBase64(oversized) },
        }),
      }),
    );
    expect(demo.status).toBe(413);

    delete process.env.POLARIS_SIGNING_SEED;
    process.env.POLARIS_API_KEYS = 'live_key:ten_acme';
    resetPolarisDemo({ seedVelocity: false });
    const tenant = await postVerify(
      new Request('http://localhost/api/v1/polaris/verify', {
        method: 'POST',
        headers: { Authorization: 'Bearer live_key', 'Content-Type': 'application/json' },
        body: JSON.stringify(scenarioRequest('clean')),
      }),
    );
    expect(tenant.status).toBe(503);
    expect(JSON.stringify(await tenant.json())).not.toMatch(/seed|POLARIS_SIGNING/i);

    const demoOk = await postVerify(
      new Request('http://localhost/api/v1/polaris/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${DEMO_SANDBOX_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(scenarioRequest('clean')),
      }),
    );
    expect(demoOk.status).toBe(200);
    expect(((await demoOk.json()) as Receipt).verdict).toBe('PASS');
  });

  it('signs non-demo receipts with a distinct production key id when a seed is configured', async () => {
    process.env.POLARIS_SIGNING_SEED = 'unit-test-production-seed';
    process.env.POLARIS_API_KEYS = 'live_key:ten_acme';
    const receipts = new Map<string, Record<string, unknown>>();
    const mock = {
      rpc: async () => ({ data: 'ok', error: null }),
      from: () => ({
        select: () => {
          const chain = {
            eq: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
            gte: () => chain,
          };
          return chain;
        },
        insert: async (row: Record<string, unknown>) => {
          receipts.set(String(row.jti), row);
          return { error: null };
        },
      }),
    };
    const runtime = runtimeForTenant(
      'ten_acme',
      resetPolarisDemo({
        seedVelocity: false,
        policyLoader: async () => ({ ...DEMO_POLICY, tenant_id: 'ten_acme', policy_id: 'pol_acme_1' }),
        aiRunner: async () => cleanExtraction(),
      }),
    );
    expect(runtime?.signer?.keyId).toBe(DEFAULT_PRODUCTION_KEY_ID);
    const outcome = await verifyInvoice({
      tenantId: 'ten_acme',
      mode: 'tenant',
      body: {
        policy_id: 'pol_acme_1',
        document: { media_type: 'application/pdf', content_base64: plainPdfBase64('prod-key') },
      },
      runtime: runtime!,
      store: createPostgresStore(mock as never),
    });
    expect(outcome.kind === 'receipt' && outcome.receipt.key_id).toBe(DEFAULT_PRODUCTION_KEY_ID);
  });

  it('persists demo receipts in polaris_demo_receipts and isolates sessions', async () => {
    const receipts = new Map<string, Record<string, unknown>>();
    const velocity: Array<Record<string, unknown>> = [];
    const mock = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        if (fn !== 'polaris_record_demo_pass') return { data: null, error: { message: 'unknown' } };
        for (const existing of receipts.values()) {
          if (existing.verdict === 'PASS' && existing.session_scope === args.p_session_scope && existing.invoice_hash === args.p_invoice_hash) {
            return { data: 'duplicate', error: null };
          }
        }
        receipts.set(String(args.p_jti), {
          session_scope: args.p_session_scope,
          vendor_id: args.p_vendor_id,
          invoice_number_norm: args.p_invoice_number_norm,
          invoice_hash: args.p_invoice_hash,
          created_at: args.p_created_at,
          jti: args.p_jti,
          verdict: 'PASS',
          consumed_at: null,
          expires_at: args.p_expires_at,
        });
        velocity.push({ session_scope: args.p_session_scope, vendor_id: args.p_vendor_id, amount_minor: args.p_amount_minor, created_at: args.p_created_at });
        return { data: 'ok', error: null };
      },
      from: (table: string) => {
        if (table === 'polaris_demo_receipts') {
          return {
            select: () => {
              const filters: Record<string, unknown> = {};
              const chain = {
                eq: (col: string, val: unknown) => {
                  filters[col] = val;
                  return chain;
                },
                limit: () => chain,
                maybeSingle: async () => {
                  for (const row of receipts.values()) {
                    if (Object.entries(filters).every(([k, v]) => row[k] === v)) return { data: row, error: null };
                  }
                  return { data: null, error: null };
                },
              };
              return chain;
            },
            insert: async (row: Record<string, unknown>) => {
              receipts.set(String(row.jti), row);
              return { error: null };
            },
            update: (patch: Record<string, unknown>) => {
              const filters: Record<string, unknown> = {};
              const chain = {
                eq: (col: string, val: unknown) => {
                  filters[col] = val;
                  return chain;
                },
                is: () => chain,
                gt: () => chain,
                select: () => chain,
                maybeSingle: async () => {
                  for (const row of receipts.values()) {
                    if (Object.entries(filters).every(([k, v]) => row[k] === v) && row.consumed_at == null) {
                      Object.assign(row, patch);
                      return { data: { jti: row.jti }, error: null };
                    }
                  }
                  return { data: null, error: null };
                },
              };
              return chain;
            },
          };
        }
        return {
          select: () => {
            const chain = {
              eq: () => chain,
              gte: () => chain,
              limit: async () => ({ data: velocity, error: null }),
            };
            return chain;
          },
        };
      },
    };
    const store = createDemoPostgresStore(mock as never);
    const runtime = resetPolarisDemo({ seedVelocity: false });
    const body = scenarioRequest('clean');
    const first = await verifyInvoice({
      tenantId: 'ten_demo',
      storeScope: 'ten_demo:session_alpha_1',
      mode: 'demo',
      body,
      runtime,
      store,
    });
    expect(first.kind === 'receipt' && first.receipt.verdict).toBe('PASS');
    const replay = await verifyInvoice({
      tenantId: 'ten_demo',
      storeScope: 'ten_demo:session_alpha_1',
      mode: 'demo',
      body,
      runtime,
      store,
    });
    expect(replay.kind === 'receipt' && replay.receipt.verdict).toBe('FAIL');
    const other = await verifyInvoice({
      tenantId: 'ten_demo',
      storeScope: 'ten_demo:session_beta_1',
      mode: 'demo',
      body,
      runtime,
      store,
    });
    expect(other.kind === 'receipt' && other.receipt.verdict).toBe('PASS');
    if (first.kind === 'receipt') {
      expect(await store.consume(first.receipt.jti, runtime.now(), 'ten_demo:session_alpha_1')).toBe('ok');
      expect(await store.consume(first.receipt.jti, runtime.now(), 'ten_demo:session_beta_1')).toBe('missing');
    }
  });

  it('rejects atomic velocity cap breaches on the Postgres record path', async () => {
    const mock = {
      rpc: async () => ({ data: 'velocity_exceeded', error: null }),
      from: () => ({
        select: () => {
          const chain = {
            eq: () => chain,
            limit: () => chain,
            maybeSingle: async () => ({ data: null, error: null }),
            gte: () => chain,
          };
          return chain;
        },
        insert: async () => ({ error: null }),
      }),
    };
    const store = createPostgresStore(mock as never);
    const runtime = resetPolarisDemo({
      seedVelocity: false,
      policyLoader: async () => ({ ...DEMO_POLICY, tenant_id: 'ten_acme', policy_id: 'pol_acme_1' }),
      aiRunner: async () => cleanExtraction(),
    });
    process.env.POLARIS_SIGNING_SEED = 'unit-test-production-seed';
    const signed = runtimeForTenant('ten_acme', runtime);
    const outcome = await verifyInvoice({
      tenantId: 'ten_acme',
      mode: 'tenant',
      body: {
        policy_id: 'pol_acme_1',
        document: { media_type: 'application/pdf', content_base64: plainPdfBase64('velocity') },
      },
      runtime: signed!,
      store,
    });
    expect(outcome.kind === 'receipt' && outcome.receipt.verdict).toBe('ESCALATE');
  });

  it('keeps discovery artifacts factual and preserves existing llms.txt lines', async () => {
    const llms = readFileSync('public/llms.txt', 'utf8');
    expect(llms.startsWith('# Ursa Invoice\n')).toBe(true);
    expect(llms).toContain('https://www.ursadefi.com/products/polaris-one');
    expect(llms).toContain('## Polaris One');
    expect(llms).toContain('/api/v1/polaris/mcp');
    expect(llms).toContain('/polaris-openapi.json');
    expect(llms).toContain('/.well-known/polaris-agent-card.json');
    expect(llms).toContain('/api/v1/polaris/changelog');
    expect(llms).toContain('/polaris-changelog.json');
    const ursaLines = llms.split('## Polaris One')[0];
    expect(ursaLines.startsWith('# Ursa Invoice\n')).toBe(true);
    expect(ursaLines).toContain('You sign in with Xaman, the XRPL wallet app, so there\'s no password.');

    const openapi = JSON.parse(readFileSync('public/polaris-openapi.json', 'utf8')) as { openapi: string; paths: Record<string, unknown> };
    expect(openapi.openapi).toBe('3.1.0');
    expect(Object.keys(openapi.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/polaris/verify',
        '/api/v1/polaris/receipts/consume',
        '/api/v1/polaris/mcp',
        '/api/v1/polaris/pilot-requests',
        '/api/v1/polaris/agent-card',
        '/api/v1/polaris/changelog',
      ]),
    );

    const cardFile = JSON.parse(readFileSync('public/.well-known/polaris-agent-card.json', 'utf8'));
    expect(cardFile).toEqual(POLARIS_AGENT_CARD);
    const cardRoute = await getAgentCard();
    expect(cardRoute.headers.get('content-type')).toContain('application/json');
    expect(await cardRoute.json()).toEqual(POLARIS_AGENT_CARD);

    const publicText = [
      llms,
      readFileSync('public/polaris-openapi.json', 'utf8'),
      readFileSync('public/.well-known/polaris-agent-card.json', 'utf8'),
      readFileSync('docs/polaris-one/directory-submissions.md', 'utf8'),
    ].join('\n');
    expect(publicText).not.toMatch(/POLARIS_SIGNING_SEED|polaris-one-demo-signing-seed|RESEND_API_KEY|SUPABASE_SECRET/);
    expect(publicText).not.toMatch(/\b\d{2,3}%\s+accuracy\b/i);

    const polarisPage = readFileSync('src/app/products/polaris-one/page.tsx', 'utf8');
    expect(polarisPage).toContain("siteName: 'Polaris One'");
    expect(polarisPage).not.toContain('Ursa Invoice');
  });

  it('keeps ten_demo on the demo seed even when a production signing seed is set', async () => {
    process.env.POLARIS_SIGNING_SEED = 'unit-test-production-seed';
    const demo = resolveSignerForTenant('ten_demo');
    expect(demo.ok).toBe(true);
    if (!demo.ok || !demo.signer) return;
    expect(demo.signer.keyId).toBe(SIGNING_KEY_ID);
    expect(demo.signer.publicKeyRaw.equals(signerFromSeed(DEMO_SIGNING_SEED, SIGNING_KEY_ID).publicKeyRaw)).toBe(true);

    const runtime = resetPolarisDemo({ seedVelocity: false });
    const outcome = await verifyInvoice({ tenantId: 'ten_demo', body: scenarioRequest('clean'), runtime });
    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.key_id).toBe(SIGNING_KEY_ID);
    const prod = publicKeyForId(DEFAULT_PRODUCTION_KEY_ID);
    expect(prod).toBeTruthy();
    expect(verifyReceiptWithSigner(outcome.receipt, demo.signer)).toBe(true);
    expect(verifyReceiptSignature(outcome.receipt, prod!.publicKey, DEFAULT_PRODUCTION_KEY_ID)).toBe(false);
    expect(verifyReceiptSignature({ ...outcome.receipt, key_id: DEFAULT_PRODUCTION_KEY_ID }, demo.signer.publicKey, SIGNING_KEY_ID)).toBe(
      false,
    );
  });
});
