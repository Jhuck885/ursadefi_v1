import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('server-only', () => ({}));

import {
  generateApiKey,
  hashApiKey,
  isValidApiKeyFormat,
  signUrsaWebhookPayload,
  verifyStripeSignature,
  verifyUrsaWebhookSignature,
} from '../saas/crypto';
import { invoiceQuote, isInvoiceExpired } from '../dal/pay-math';

type Row = Record<string, any>;
const tables: Record<string, Row[]> = {
  invoices: [],
  saas_apps: [],
  webhook_deliveries: [],
};

let rlAllowed = true;
vi.mock('../auth-store', () => ({
  AuthStoreUnavailable: class extends Error {},
  consumeAttempt: vi.fn(async () => ({ ok: rlAllowed, retryAfterSec: rlAllowed ? 0 : 300 })),
}));

function fakeTable(name: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
  let payload: any = null;
  let wantRows = false;
  const rows = () => (tables[name] ?? []).filter((r) => filters.every((f) => f(r)));
  const exec = () => {
    if (op === 'select') return { data: rows(), error: null };
    if (op === 'insert') {
      const list = (Array.isArray(payload) ? payload : [payload]).map((r) => ({
        created_at: new Date().toISOString(),
        ...r,
      }));
      tables[name].push(...list);
      return { data: list, error: null };
    }
    if (op === 'upsert') {
      const ex = tables[name].find((r) => r.idempotency_key && r.idempotency_key === payload.idempotency_key);
      if (ex) return { data: null, error: null };
      const rec = { id: `wh_${tables[name].length + 1}`, created_at: new Date().toISOString(), ...payload };
      tables[name].push(rec);
      return { data: rec, error: null };
    }
    const hit = rows();
    hit.forEach((r) => Object.assign(r, payload));
    return { data: wantRows ? hit.map((r) => ({ id: r.id })) : null, error: null };
  };
  const api: any = {
    select: () => {
      if (op !== 'select') wantRows = true;
      return api;
    },
    insert: (p: any) => ((op = 'insert'), (payload = p), api),
    upsert: (p: any) => ((op = 'upsert'), (payload = p), api),
    update: (p: any) => ((op = 'update'), (payload = p), api),
    eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), api),
    in: (k: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[k])), api),
    maybeSingle: async () => {
      const r = exec();
      const d = Array.isArray(r.data) ? r.data[0] ?? null : r.data;
      return { data: d, error: r.error };
    },
    single: async () => {
      const r = exec();
      const d = Array.isArray(r.data) ? r.data[0] ?? null : r.data;
      return { data: d, error: r.error };
    },
    then: (res: any, rej: any) => Promise.resolve(exec()).then(res, rej),
  };
  return api;
}

vi.mock('../supabase-admin', () => ({
  getSupabaseAdmin: () => ({ from: (t: string) => fakeTable(t) }),
}));

import { createCheckoutSession } from '../saas/checkout';
import { markInvoiceFiatPaid, markInvoiceFiatReversed } from '../dal/invoices';
import type { SaasAppRecord } from '../saas/apps';

const APP: SaasAppRecord = {
  id: 'app_test',
  wallet_address: 'rAliceAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  name: 'Leviathan 3.0',
  api_key_prefix: 'ursa_live_123456',
  mode: 'live',
  webhook_url: 'https://example.com/webhooks/ursadefi',
  webhook_secret: 'whsec_test_secret_1234567890',
  max_invoice_usd: 500,
  max_per_hour: 60,
  max_open_per_customer: 2,
  auto_waive_fee: true,
  active: true,
  created_at: new Date().toISOString(),
};

beforeEach(() => {
  tables.invoices = [];
  tables.saas_apps = [APP];
  tables.webhook_deliveries = [];
  rlAllowed = true;
});

describe('saas/crypto', () => {
  it('generates and hashes valid API keys', () => {
    const g = generateApiKey('live');
    expect(isValidApiKeyFormat(g.key)).toBe(true);
    expect(g.key.startsWith('ursa_live_')).toBe(true);
    expect(hashApiKey(g.key)).toBe(g.hash);
    expect(isValidApiKeyFormat('ursa_live_short')).toBe(false);
  });

  it('signs and verifies Ursa-Signature headers in constant time', () => {
    const body = JSON.stringify({ event: 'checkout.session.completed', total: 50.25 });
    const secret = 'whsec_abc123';
    const ts = 1_800_000_000;
    const header = signUrsaWebhookPayload(body, secret, ts);
    expect(verifyUrsaWebhookSignature(body, header, secret, 300, ts + 30)).toBe(true);
    expect(verifyUrsaWebhookSignature(body, header, 'wrong_secret', 300, ts + 30)).toBe(false);
    expect(verifyUrsaWebhookSignature(`${body} `, header, secret, 300, ts + 30)).toBe(false);
    expect(verifyUrsaWebhookSignature(body, header, secret, 300, ts + 400)).toBe(false);
  });

  it('verifies Stripe-Signature with multiple v1 entries', () => {
    const body = '{"id":"evt_1"}';
    const secret = 'whsec_stripe_123';
    const ts = 1_800_000_000;
    const valid = signUrsaWebhookPayload(body, secret, ts);
    const sigPart = valid.split(',')[1];
    const rotated = `t=${ts},v1=deadbeef,${sigPart}`;
    expect(verifyStripeSignature(body, rotated, secret, 300, ts + 10)).toBe(true);
  });
});

describe('invoice expiry in pay-math', () => {
  it('refuses expired payable invoices', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(isInvoiceExpired({ expires_at: past })).toBe(true);
    const q = invoiceQuote({
      id: 'INV-EXP',
      wallet_address: APP.wallet_address,
      receiver: APP.wallet_address,
      status: 'sent',
      items: [{ desc: 'Item', qty: 1, price: 30 }],
      total: 30.15,
      expires_at: past,
    });
    expect(q.ok).toBe(false);
    if (!q.ok) expect(q.error).toMatch(/expired/i);
  });
});

describe('saas/checkout rogue-agent guardrails', () => {
  it('requires Idempotency-Key and replays duplicate requests', async () => {
    await expect(
      createCheckoutSession(APP, { external_customer_id: 'u1', subtotal_usd: 50 }, 'https://www.ursadefi.com', null),
    ).rejects.toMatchObject({ status: 400 });

    const first = await createCheckoutSession(
      APP,
      { external_customer_id: 'u1', subtotal_usd: 50, success_url: 'https://leviathan.app/ok' },
      'https://www.ursadefi.com',
      'idem_key_0001',
    );
    expect(first.replayed).toBe(false);
    expect(first.amount_total_usd).toBe(50.25);
    expect(first.checkout_url).toMatch(/^https:\/\/www\.ursadefi\.com\/pay\/INV-SAAS-.*#t=[0-9a-f]{64}$/);

    const second = await createCheckoutSession(
      APP,
      { external_customer_id: 'u1', subtotal_usd: 50 },
      'https://www.ursadefi.com',
      'idem_key_0001',
    );
    expect(second.replayed).toBe(true);
    expect(second.invoice_id).toBe(first.invoice_id);
    expect(tables.invoices.length).toBe(1);
  });

  it('enforces $25 floor and per-app max ceiling', async () => {
    await expect(
      createCheckoutSession(APP, { external_customer_id: 'u1', subtotal_usd: 10 }, 'https://www.ursadefi.com', 'idem_low_001'),
    ).rejects.toMatchObject({ status: 400 });

    await expect(
      createCheckoutSession(APP, { external_customer_id: 'u1', subtotal_usd: 501 }, 'https://www.ursadefi.com', 'idem_high_001'),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('enforces per-customer open session cap and rate limits', async () => {
    await createCheckoutSession(APP, { external_customer_id: 'u1', subtotal_usd: 25 }, 'https://www.ursadefi.com', 'idem_c1_0001');
    await createCheckoutSession(APP, { external_customer_id: 'u1', subtotal_usd: 25 }, 'https://www.ursadefi.com', 'idem_c1_0002');
    await expect(
      createCheckoutSession(APP, { external_customer_id: 'u1', subtotal_usd: 25 }, 'https://www.ursadefi.com', 'idem_c1_0003'),
    ).rejects.toMatchObject({ status: 429 });

    rlAllowed = false;
    await expect(
      createCheckoutSession(APP, { external_customer_id: 'u2', subtotal_usd: 25 }, 'https://www.ursadefi.com', 'idem_c2_0001'),
    ).rejects.toMatchObject({ status: 429 });
  });
});

describe('fiat settlement and reversal', () => {
  it('verifies amount_total in cents, settles invoice, and handles refunds', async () => {
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const session = await createCheckoutSession(
      APP,
      { external_customer_id: 'u_fiat', subtotal_usd: 100 },
      'https://www.ursadefi.com',
      'idem_fiat_001',
    );

    await expect(
      markInvoiceFiatPaid({
        invoiceId: session.invoice_id,
        sessionId: 'cs_bad_amount',
        paymentIntentId: 'pi_1',
        rail: 'fiat_ach',
        amountTotalCents: 1000,
      }),
    ).rejects.toMatchObject({ status: 409 });

    const ok = await markInvoiceFiatPaid({
      invoiceId: session.invoice_id,
      sessionId: 'cs_live_1',
      paymentIntentId: 'pi_live_1',
      rail: 'fiat_ach',
      amountTotalCents: 10050,
    });
    expect(ok).toBe(true);
    expect(tables.invoices[0].status).toBe('settled');
    expect(tables.invoices[0].settlement_rail).toBe('fiat_ach');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const reversed = await markInvoiceFiatReversed({
      paymentIntentId: 'pi_live_1',
      kind: 'refunded',
      eventRef: 'evt_ref_1',
    });
    expect(reversed).toBe(true);
    expect(tables.invoices[0].status).toBe('refunded');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
