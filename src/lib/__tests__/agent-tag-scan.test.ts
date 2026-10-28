/**
 * Batch 2 agent tag-scan: validated only, unique hash/replay rejected, exact amount,
 * wrong tag ignored, $25 floor, pilot gate.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const inv = vi.hoisted(() => ({
  row: null as any,
  marked: [] as string[],
  clash: false,
  recorded: undefined as string | null | undefined,
  noUpdate: false,
  lastPayer: null as string | null | undefined,
}));

vi.mock('../dal/invoices', () => ({
  getPayableInvoice: async (id: string, tok: string) => {
    if (tok !== 'TOK' || !inv.row || id !== inv.row.id) {
      const { DalError } = await import('../dal/core');
      throw new DalError(404, 'Invoice not found');
    }
    return inv.row;
  },
  markInvoicePaidVerified: async (_id: string, txid: string, payer?: string | null) => {
    if (inv.clash) {
      inv.clash = false;
      const { DalError } = await import('../dal/core');
      throw new DalError(409, 'Transaction already used for another invoice');
    }
    if (inv.noUpdate) return false;
    inv.marked.push(txid);
    inv.lastPayer = payer ?? null;
    return true;
  },
  getPaymentTxHash: async () => inv.recorded ?? inv.marked[inv.marked.length - 1] ?? null,
}));

vi.mock('../dal/core', async () => {
  class DalError extends Error {
    constructor(
      public status: number,
      m: string,
    ) {
      super(m);
    }
  }
  return { DalError, errorStatus: (e: any) => e?.status ?? 500 };
});

import { scanForTaggedPayment } from '../dal/tag-scan';
import { RLUSD_CURRENCY_HEX, RLUSD_TESTNET_ISSUER } from '../stablecoins';
import { MIN_INVOICE_AMOUNT_USD } from '../constants';

const OWNER = 'rKwAn4ahomqxeurGaveDSHvGEH3fGMQwYR';
const R = 'rKwAn4ahomqxeurGaveDSHvGEH3fGMQwYR';
const TAG = 123456789;
const H = (c: string) => c.repeat(64);

function rlusdTx(value: string, o: Record<string, any> = {}) {
  const iss = o.issuer ?? RLUSD_TESTNET_ISSUER;
  const amt = { currency: RLUSD_CURRENCY_HEX, issuer: iss, value };
  return {
    hash: o.hash ?? H('A'),
    validated: o.validated !== false,
    TransactionType: 'Payment',
    Destination: o.dest ?? R,
    DestinationTag: o.tag ?? TAG,
    Amount: amt,
    close_time_iso: o.at ?? '2026-10-28T18:00:00Z',
    meta: {
      TransactionResult: o.result ?? 'tesSUCCESS',
      delivered_amount: o.delivered ?? amt,
    },
  };
}

function baseRow(over: Record<string, unknown> = {}) {
  const sub = MIN_INVOICE_AMOUNT_USD;
  const total = Math.round(sub * 100 * 1.005) / 100; // 25.125 → 25.13 cents-safe via feeCents
  // Use exact feeCents path: 25.00 -> fee 0.13? PLATFORM_FEE_RATE 0.005 → 12.5 cents rounds?
  // checkAmounts uses feeCents(subCents). For 2500 cents, fee = round(2500*0.005)=13 → total 25.13
  return {
    id: 'INV-X',
    wallet_address: OWNER,
    receiver: R,
    status: 'sent',
    destination_tag: TAG,
    items: [{ qty: 1, price: sub }],
    total: 25.13,
    created_at: '2026-10-28T17:00:00Z',
    ...over,
  };
}

describe('agent tag-scan (Batch 2)', () => {
  const deps = (txs: any[] | null) => ({
    fetchTaggedPayments: vi.fn(async () => txs),
    getPaymentTxHash: async () => inv.recorded ?? inv.marked[inv.marked.length - 1] ?? null,
    getXrpUsdAtLedger: async () => null,
    claimXrpValuation: async () => true,
  });

  beforeEach(() => {
    inv.row = baseRow();
    inv.marked = [];
    inv.clash = false;
    inv.recorded = undefined;
    inv.noUpdate = false;
    inv.lastPayer = null;
    process.env.XRPL_NETWORK = 'testnet';
    process.env.VERCEL_ENV = 'development';
    process.env.X402_ENABLED = 'true';
    process.env.X402_PILOT_WALLETS = OWNER;
    delete process.env.URSA_TESTNET_RLUSD_ISSUER;
  });

  it('exact RLUSD + validated + pilot → paid by agent', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('25.13')]));
    expect(r).toMatchObject({ paid: true, asset: 'RLUSD', payer: 'agent' });
    expect(inv.lastPayer).toBe('agent');
    expect(inv.marked).toHaveLength(1);
  });

  it('rejects unvalidated tx', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('25.13', { validated: false })]));
    expect(r.paid).toBe(false);
    expect(inv.marked).toEqual([]);
  });

  it('overpay is not agent; exchange path marks human', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('30.00')]));
    expect(r).toMatchObject({ paid: true, payer: 'human' });
    expect(inv.lastPayer).toBe('human');
  });

  it('underpay rejected', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('1.00')]));
    expect(r.paid).toBe(false);
    expect(inv.marked).toEqual([]);
  });

  it('wrong destination tag ignored', async () => {
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('25.13', { tag: TAG + 1 })]));
    expect(r.paid).toBe(false);
    expect(inv.marked).toEqual([]);
  });

  it('unique hash / replay: clash skips to next valid exact tx', async () => {
    inv.clash = true;
    const r = await scanForTaggedPayment(
      'INV-X',
      'TOK',
      deps([rlusdTx('25.13', { hash: H('B') }), rlusdTx('25.13', { hash: H('C') })]),
    );
    expect(r).toMatchObject({ paid: true, txid: H('C'), payer: 'agent' });
  });

  it('pilot off → human payer even on exact RLUSD', async () => {
    process.env.X402_ENABLED = 'false';
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('25.13')]));
    expect(r).toMatchObject({ paid: true, payer: 'human' });
    expect(inv.lastPayer).toBe('human');
  });

  it('seller not allowlisted → human, not agent', async () => {
    process.env.X402_PILOT_WALLETS = 'rSomeOtherWalletXXXXXXXXXXXXXXXXX';
    const r = await scanForTaggedPayment('INV-X', 'TOK', deps([rlusdTx('25.13')]));
    expect(r).toMatchObject({ paid: true, payer: 'human' });
  });

  it('$25 floor: below-min invoice refuses', async () => {
    inv.row = baseRow({ items: [{ qty: 1, price: 10 }], total: 10.05 });
    await expect(scanForTaggedPayment('INV-X', 'TOK', deps([]))).rejects.toMatchObject({ status: 409 });
  });
});

describe('0012 payer migration', () => {
  it('adds nullable payer with agent|human check and keeps lockdown', async () => {
    const sql = (await import('fs')).readFileSync('supabase/migrations/0012_payer.sql', 'utf8');
    expect(sql).toContain("add column if not exists payer text");
    expect(sql).toContain("payer in ('agent', 'human')");
    expect(sql).toContain('revoke all on table public.invoices from public, anon, authenticated');
  });
});
