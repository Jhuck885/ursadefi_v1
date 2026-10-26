/**
 * Hard-coded sample data for the view-only /demo routes. Nothing here is read from or written to
 * a database, wallet or ledger.
 *
 * - Every id starts with DEMO- (never INV-), so no server route accepts them.
 * - Addresses contain '0' and 'O', which are not in the XRPL base58 alphabet, so they can never be
 *   real XRPL accounts.
 */
import type { Invoice } from '@/types';
import type { DemoSidebarData } from '@/components/layout/RightSidebar';
import type { View as PayView } from '@/app/pay/[invoiceId]/PayPageClient';

export const DEMO_COMPANY = 'Demo Co';
export const DEMO_WALLET = 'rDEMO0DEMO0C0000000000000000000000';
export const DEMO_DESTINATION_TAG = 100001;

const day = (offset: number) => new Date(Date.UTC(2026, 9, 26 + offset)).toISOString();
const date = (offset: number) => day(offset).slice(0, 10);

function demoInvoice(
  n: number,
  to: string,
  desc: string,
  subtotal: number,
  status: string,
  dueOffset: number,
): Invoice {
  const fee = Math.round(subtotal * 0.01 * 100) / 100;
  const total = Math.round((subtotal + fee) * 100) / 100;
  return {
    id: `DEMO-000${n}`,
    from: DEMO_COMPANY,
    to,
    items: [{ desc, qty: 1, price: subtotal }],
    subtotal,
    platformFee: fee,
    feeRate: 0.01,
    total,
    xrpAmount: Math.round((total / 2.5) * 1e6) / 1e6,
    receiver: DEMO_WALLET,
    currency: 'RLUSD',
    dueDate: date(dueOffset),
    description: desc,
    status,
    created_at: day(-n),
    pay_token: null,
    destination_tag: DEMO_DESTINATION_TAG + n,
  };
}

export const DEMO_INVOICES: Invoice[] = [
  demoInvoice(1, 'Sample Client A (demo)', 'Website redesign, phase 1 (sample)', 2400, 'draft', 14),
  demoInvoice(2, 'Sample Client B (demo)', 'Monthly retainer, October (sample)', 1500, 'sent', 7),
  demoInvoice(3, 'Sample Client C (demo)', 'Logo and brand kit (sample)', 650, 'overdue', -3),
  demoInvoice(4, 'Sample Client D (demo)', 'API integration (sample)', 3200, 'paid_fee_due', -10),
  demoInvoice(5, 'Sample Client E (demo)', 'Consulting, 8 hours (sample)', 960, 'settled', -20),
];

export const DEMO_SIDEBAR: DemoSidebarData = {
  quotes: {
    xrp: { usd: 2.5, change24h: 1.25, eur: 2.3, jpy: 380 },
    btc: { usd: 100000, change24h: -0.5, eur: 92000, jpy: 15200000 },
    stale: false,
    asOf: 0,
  },
  mstr: { price: 400, changePct: 0.8 },
  outstanding: DEMO_INVOICES.filter((i) => ['draft', 'sent', 'overdue'].includes(String(i.status))),
};

const payInvoice = DEMO_INVOICES[1];

/** Payer-side view of DEMO-0002, in the shape /api/pay/invoice returns. */
export const DEMO_PAY_VIEW: PayView = {
  id: payInvoice.id,
  status: 'sent',
  payable: true,
  currency: 'USD',
  payee: DEMO_COMPANY,
  receiver: DEMO_WALLET,
  dueDate: payInvoice.dueDate ?? null,
  description: payInvoice.description ?? null,
  items: payInvoice.items,
  subtotal: payInvoice.subtotal ?? null,
  fee: payInvoice.platformFee ?? null,
  total: payInvoice.total,
  xrpAmount: payInvoice.xrpAmount,
  destinationTag: payInvoice.destination_tag ?? null,
  issuerLogo: null,
};
