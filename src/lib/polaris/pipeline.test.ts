import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { POST as postVerify } from '@/app/api/v1/polaris/verify/route';
import { authenticatePolarisRequest } from './auth';
import { DEMO_POLICY_ID, DEMO_SANDBOX_KEY } from './demo-public';
import { bytesToBase64, scenarioRequest } from './fixtures';
import { sha256Hex } from './hash';
import { AI_MODEL_PINS, AI_MODEL_PINS_HASH, type AiExtraction } from './pdf-ai';
import { DEMO_POLICY, loadPolicy } from './policy';
import { PDF_AI_RATE_LIMIT, resetPdfAiRateLimit } from './rate-limit';
import { resetPolarisDemo } from './runtime';
import { createPostgresStore } from './store';
import { verifyInvoice } from './verify';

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

const ENV_KEYS = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'POLARIS_API_KEYS'] as const;
const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  resetPdfAiRateLimit();
  resetPolarisDemo({ seedVelocity: true });
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  resetPdfAiRateLimit();
  vi.restoreAllMocks();
});

describe('real 3-model native PDF verification path', () => {
  it('verifies an ordinary PDF without embedded JSON markers across 3 AI Gateway models and signs PASS', async () => {
    const calls: string[] = [];
    const runtime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async ({ model }) => {
        calls.push(model);
        return cleanExtraction();
      },
    });

    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: {
          filename: 'real-vendor-invoice.pdf',
          media_type: 'application/pdf',
          content_base64: plainPdfBase64(),
        },
      },
      runtime,
    });

    expect(calls).toEqual(AI_MODEL_PINS.map((pin) => pin.pin));
    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.verdict).toBe('PASS');
    expect(outcome.receipt.model_pins_hash).toBe(AI_MODEL_PINS_HASH);
    expect(outcome.receipt.consensus?.passed).toBe(true);
    expect(outcome.receipt.consensus?.affirmations).toBe(3);
    expect(outcome.receipt.ed25519_signature).toBeTruthy();
    expect(outcome.receipt.document_invoice?.invoice_number).toBe('INV-2099');
  });

  it('short-circuits identical duplicate PDF hashes before calling Layer 2 AI models', async () => {
    let aiCalls = 0;
    const runtime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async () => {
        aiCalls += 1;
        return cleanExtraction();
      },
    });
    const body = {
      policy_id: DEMO_POLICY_ID,
      document: {
        filename: 'real-vendor-invoice.pdf',
        media_type: 'application/pdf',
        content_base64: plainPdfBase64(),
      },
    };

    const first = await verifyInvoice({ tenantId: 'ten_demo', storeScope: 'ten_demo:dup_test', body, runtime });
    expect(first.kind === 'receipt' && first.receipt.verdict).toBe('PASS');
    expect(aiCalls).toBe(3);

    const second = await verifyInvoice({ tenantId: 'ten_demo', storeScope: 'ten_demo:dup_test', body, runtime });
    expect(second.kind === 'receipt' && second.receipt.verdict).toBe('FAIL');
    expect(aiCalls).toBe(3);
  });

  it('fails closed to ESCALATE when the 3 models disagree on extracted financial fields', async () => {
    const runtime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async ({ model }) => {
        if (model === AI_MODEL_PINS[1].pin) {
          return cleanExtraction({ total_minor: 42800 });
        }
        return cleanExtraction();
      },
    });

    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: {
          filename: 'ambiguous.pdf',
          media_type: 'application/pdf',
          content_base64: plainPdfBase64('ambiguous'),
        },
      },
      runtime,
    });

    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.verdict).toBe('ESCALATE');
    expect(outcome.receipt.consensus?.passed).toBe(false);
    expect(outcome.receipt.reasons[0]).toContain('Models disagreed on invoice total');
  });

  it('fails closed to ESCALATE when one model times out', async () => {
    const runtime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async ({ model }) => {
        if (model === AI_MODEL_PINS[2].pin) {
          const err = new Error('timed out');
          err.name = 'TimeoutError';
          throw err;
        }
        return cleanExtraction();
      },
    });

    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: {
          filename: 'slow.pdf',
          media_type: 'application/pdf',
          content_base64: plainPdfBase64('slow'),
        },
      },
      runtime,
    });

    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.verdict).toBe('ESCALATE');
    expect(outcome.receipt.consensus?.passed).toBe(false);
    expect(outcome.receipt.consensus?.votes[2].vote).toBe('TIMEOUT');
  });

  it('returns FAIL when an uploaded PDF has a different payout destination than the server policy', async () => {
    const runtime = resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async () => cleanExtraction({ payout_destination: 'ACH ****7730' }),
    });

    const outcome = await verifyInvoice({
      tenantId: 'ten_demo',
      body: {
        policy_id: DEMO_POLICY_ID,
        document: {
          filename: 'altered.pdf',
          media_type: 'application/pdf',
          content_base64: plainPdfBase64('altered'),
        },
      },
      runtime,
    });

    expect(outcome.kind).toBe('receipt');
    if (outcome.kind !== 'receipt') return;
    expect(outcome.receipt.verdict).toBe('FAIL');
    expect(outcome.receipt.reasons[0]).toContain('Payout destination differs');
  });

  it('rate-limits uploaded non-fixture PDFs in the public demo while keeping sample fixtures unthrottled', async () => {
    resetPolarisDemo({
      seedVelocity: true,
      aiRunner: async () => cleanExtraction({ payout_destination: 'ACH ****7730' }),
    });

    for (let i = 0; i < PDF_AI_RATE_LIMIT.max; i += 1) {
      const okResp = await postVerify(
        new Request('https://www.ursadefi.com/api/v1/polaris/verify', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.77',
          },
          body: JSON.stringify({
            policy_id: DEMO_POLICY_ID,
            document: { filename: `u${i}.pdf`, media_type: 'application/pdf', content_base64: plainPdfBase64(`u${i}`) },
          }),
        }),
      );
      expect(okResp.status).toBe(200);
    }

    const throttled = await postVerify(
      new Request('https://www.ursadefi.com/api/v1/polaris/verify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.77',
        },
        body: JSON.stringify({
          policy_id: DEMO_POLICY_ID,
          document: { filename: 'over.pdf', media_type: 'application/pdf', content_base64: plainPdfBase64('over') },
        }),
      }),
    );
    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers.get('retry-after'))).toBeGreaterThan(0);

    const fixture = await postVerify(
      new Request('https://www.ursadefi.com/api/v1/polaris/verify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${DEMO_SANDBOX_KEY}`,
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.77',
        },
        body: JSON.stringify(scenarioRequest('clean')),
      }),
    );
    expect(fixture.status).toBe(200);
  });
});

describe('Postgres store and tenant API key / policy resolution', () => {
  it('handles atomic PASS unique-conflict races and atomic receipt consume states', async () => {
    const receipts = new Map<string, Record<string, unknown>>();
    const velocity: Array<Record<string, unknown>> = [];

    const mockSupabase = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        if (fn !== 'polaris_record_pass') return { data: null, error: { message: 'unknown rpc' } };
        const row = {
          jti: args.p_jti,
          verdict_id: args.p_verdict_id,
          tenant_id: args.p_tenant_id,
          policy_id: args.p_policy_id,
          policy_hash: args.p_policy_hash,
          vendor_id: args.p_vendor_id,
          invoice_number_norm: args.p_invoice_number_norm,
          invoice_hash: args.p_invoice_hash,
          verdict: 'PASS',
          amount_minor: args.p_amount_minor,
          currency: args.p_currency,
          payout_destination: args.p_payout_destination,
          key_id: args.p_key_id,
          receipt_json: args.p_receipt_json,
          created_at: args.p_created_at,
          expires_at: args.p_expires_at,
          consumed_at: null,
        };
        for (const existing of receipts.values()) {
          if (existing.verdict !== 'PASS' || existing.tenant_id !== row.tenant_id) continue;
          if (
            (existing.vendor_id === row.vendor_id && existing.invoice_number_norm === row.invoice_number_norm) ||
            existing.invoice_hash === row.invoice_hash
          ) {
            return { data: 'duplicate', error: null };
          }
        }
        const tenantSpend = velocity
          .filter((v) => v.tenant_id === row.tenant_id)
          .reduce((sum, v) => sum + Number(v.amount_minor), 0);
        if (tenantSpend + Number(row.amount_minor) > Number(args.p_velocity_cap_minor_24h)) {
          return { data: 'velocity_exceeded', error: null };
        }
        receipts.set(String(row.jti), row);
        velocity.push({
          tenant_id: row.tenant_id,
          vendor_id: row.vendor_id,
          jti: row.jti,
          amount_minor: row.amount_minor,
          created_at: row.created_at,
        });
        return { data: 'ok', error: null };
      },
      from: (table: string) => {
        if (table === 'polaris_receipts') {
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
                    const match = Object.entries(filters).every(([k, v]) => row[k] === v);
                    if (match) return { data: row, error: null };
                  }
                  return { data: null, error: null };
                },
              };
              return chain;
            },
            insert: async (row: Record<string, unknown>) => {
              if (row.verdict === 'PASS') {
                for (const existing of receipts.values()) {
                  if (existing.verdict !== 'PASS' || existing.tenant_id !== row.tenant_id) continue;
                  if (
                    (existing.vendor_id === row.vendor_id && existing.invoice_number_norm === row.invoice_number_norm) ||
                    existing.invoice_hash === row.invoice_hash
                  ) {
                    return { error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
                  }
                }
              }
              receipts.set(String(row.jti), { ...row, consumed_at: null });
              return { error: null };
            },
            update: (patch: Record<string, unknown>) => {
              const filters: Record<string, unknown> = {};
              let gtExpiry = '';
              let needNullConsumed = false;
              const chain = {
                eq: (col: string, val: unknown) => {
                  filters[col] = val;
                  return chain;
                },
                is: (col: string, val: unknown) => {
                  if (col === 'consumed_at' && val === null) needNullConsumed = true;
                  return chain;
                },
                gt: (_col: string, val: string) => {
                  gtExpiry = val;
                  return chain;
                },
                select: () => chain,
                maybeSingle: async () => {
                  for (const row of receipts.values()) {
                    const match = Object.entries(filters).every(([k, v]) => row[k] === v);
                    if (!match) continue;
                    if (needNullConsumed && row.consumed_at !== null) continue;
                    if (gtExpiry && String(row.expires_at) <= gtExpiry) continue;
                    Object.assign(row, patch);
                    return { data: { jti: row.jti }, error: null };
                  }
                  return { data: null, error: null };
                },
              };
              return chain;
            },
            delete: () => ({
              eq: async (_col: string, jti: string) => {
                receipts.delete(jti);
                return { error: null };
              },
            }),
          };
        }
        if (table === 'polaris_velocity_ledger') {
          return {
            select: () => {
              let tenant = '';
              let cutoff = '';
              const chain = {
                eq: (col: string, val: string) => {
                  if (col === 'tenant_id') tenant = val;
                  return chain;
                },
                gte: (_col: string, val: string) => {
                  cutoff = val;
                  return chain;
                },
                limit: async () => ({
                  data: velocity.filter((v) => v.tenant_id === tenant && String(v.created_at) >= cutoff),
                  error: null,
                }),
              };
              return chain;
            },
            insert: async (row: Record<string, unknown>) => {
              velocity.push({ ...row });
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const pgStore = createPostgresStore(mockSupabase as unknown as Parameters<typeof createPostgresStore>[0]);
    const now = Date.parse('2026-12-18T21:30:00.000Z');
    const runtime = resetPolarisDemo({
      seedVelocity: false,
      now: () => now,
      policyLoader: async (tenantId, policyId) =>
        tenantId === 'ten_acme' && policyId === 'pol_acme_1'
          ? { ...DEMO_POLICY, tenant_id: 'ten_acme', policy_id: 'pol_acme_1' }
          : null,
      aiRunner: async () => cleanExtraction(),
    });

    const reqBody = {
      policy_id: 'pol_acme_1',
      document: { filename: 'acme.pdf', media_type: 'application/pdf', content_base64: plainPdfBase64('acme') },
    };

    const first = await verifyInvoice({
      tenantId: 'ten_acme',
      storeScope: 'ten_acme',
      mode: 'tenant',
      body: reqBody,
      runtime,
      store: pgStore,
    });
    expect(first.kind).toBe('receipt');
    if (first.kind !== 'receipt') return;
    expect(first.receipt.verdict).toBe('PASS');
    expect(velocity).toHaveLength(1);

    // Concurrent race simulation via direct recordPass on same invoice number with different hash
    const race = await pgStore.recordPass({
      receipt: {
        ...first.receipt,
        jti: 'jti_race_2',
        verdict_id: 'vrd_race_2',
        invoice_hash: `sha256:${sha256Hex('different-bytes')}`,
      },
      vendorId: 'ven_helios',
      invoiceNumberNorm: 'INV2099',
      now,
      storeScope: 'ten_acme',
    });
    expect(race.ok).toBe(false);
    expect(velocity).toHaveLength(1);

    const usage = await pgStore.usage('ten_acme', 'ven_helios', now);
    expect(usage.tenantSpend).toBe(428000);
    expect(usage.tenantCount).toBe(1);

    expect(await pgStore.consume(first.receipt.jti, now + 1000, 'ten_acme')).toBe('ok');
    expect(await pgStore.consume(first.receipt.jti, now + 2000, 'ten_acme')).toBe('used');
    expect(await pgStore.consume('jti_missing', now + 2000, 'ten_acme')).toBe('missing');
  });

  it('fails closed on authenticatePolarisRequest and loadPolicy when Supabase env is unset', async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.POLARIS_API_KEYS;

    expect(await authenticatePolarisRequest('Bearer polaris_live_unknown', new Headers())).toBeNull();
    expect(await loadPolicy('ten_acme', 'pol_acme_1')).toBeNull();
  });
});
