'use client';

import { useEffect, useState } from 'react';
import PayInvoiceButton from '@/components/invoice/PayInvoiceButton';
import ExchangePayBox from '@/components/invoice/ExchangePayBox';
import FiatPayBox from '@/components/invoice/FiatPayBox';
import BtcPayBox from '@/components/invoice/BtcPayBox';
import type { Invoice } from '@/types';
import { readAndStripPayToken, qtyText } from '@/lib/pay-link';
import PoweredByUrsa from '@/components/brand/PoweredByUrsa';
import { PLATFORM_FEE_PERCENT_LABEL } from '@/lib/constants';
import { isRenderableIssuerLogo } from '@/lib/invoice-html';

type View = {
  id: string;
  status: string;
  payable: boolean;
  currency: 'USD';
  payee: string;
  receiver: string;
  dueDate: string | null;
  description: string | null;
  items: { desc: string; qty: number; price: number }[];
  subtotal: number | null;
  fee: number | null;
  total: number | null;
  xrpAmount?: number | null;
  destinationTag?: number | null;
  issuerLogo?: string | null;
  paidBy?: 'agent' | 'human' | null;
  network?: 'mainnet' | 'testnet';
  /** False when XRP quote is refused (liquidity/depth/spread); UI is RLUSD-only. */
  xrpAvailable?: boolean;
  /** Preferred settlement asset when present (legacy unpaid may be USDC). */
  preferredAsset?: string | null;
  settlement_rail?: string | null;
  expired?: boolean;
  expiresAt?: string | null;
  successUrl?: string | null;
  fiatAvailable?: boolean;
  btcAvailable?: boolean;
};

const usd = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : `$${n.toFixed(2)}`);


// In-memory only (never storage): survives a remount/effect re-run after the fragment was stripped.
const tokenCache = new Map<string, string>();

export default function PayPageClient({ invoiceId }: { invoiceId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);
  const [fiatHint, setFiatHint] = useState<'success' | 'canceled' | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('fiat');
    if (q === 'success' || q === 'canceled') setFiatHint(q);
    // Read #t=<token> once, then remove the fragment from the address bar so it can't leak via
    // copy/paste, history sync, analytics or share buttons. Kept only in memory.
    // Keep the token across effect re-runs (React strict mode): the fragment is already stripped then.
    const t = readAndStripPayToken(window) ?? tokenCache.get(invoiceId) ?? null;
    if (t) tokenCache.set(invoiceId, t);
    setToken(t);
    if (!t) {
      setErr('This payment link is incomplete. Ask the sender for the full link.');
      return;
    }
    (async () => {
      try {
        const res = await fetch('/api/pay/invoice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          referrerPolicy: 'no-referrer',
          body: JSON.stringify({ invoiceId, token: t }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErr(res.status === 404 ? 'Invoice not found. Check the link with the sender.' : d.error || 'Could not load the invoice.');
          return;
        }
        const inv = d.invoice as View;
        setView(inv);
        const st = String(inv.status || '').toLowerCase();
        if (!inv.payable || inv.paidBy === 'agent' || inv.paidBy === 'human') {
          if (st === 'settled' || st === 'minted' || st.includes('paid') || inv.paidBy === 'agent' || inv.paidBy === 'human') {
            setPaid(true);
          }
        }
      } catch {
        setErr('Could not load the invoice.');
      }
    })();
  }, [invoiceId]);

  const invoiceForButton: Invoice | null =
    view && token
      ? ({
          id: view.id,
          from: view.payee,
          to: '',
          items: view.items,
          total: view.total ?? 0,
          receiver: view.receiver,
          status: view.status,
          pay_token: token,
          // Preferred settlement (not billing USD) so legacy USDC banner can fire on /pay.
          currency: view.preferredAsset || undefined,
          settlement_rail: view.settlement_rail || undefined,
        } as unknown as Invoice)
      : null;

  return (
    <main className="max-w-xl mx-auto px-4 py-10">
      <h1 className="text-2xl font-semibold mb-1">Pay invoice</h1>
      <p className="text-xs text-[var(--text-muted)] mb-2 [overflow-wrap:anywhere]">{invoiceId}</p>
      <p className="text-xs text-[var(--text-muted)] mb-6 break-normal [overflow-wrap:normal] [word-break:normal]">
        This link is private. Don&apos;t share or post it: anyone with it can view and pay this invoice.
      </p>

      {err && <div className="alert-danger mb-4" role="alert">{err}</div>}
      {!err && !view && <div className="text-sm text-[var(--text-muted)]">Loading…</div>}

      {view && (
        <div className="rounded-2xl border border-[var(--border-color)] p-5 space-y-4">
          <div className="pb-1">
            {view.issuerLogo && isRenderableIssuerLogo(view.issuerLogo) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={view.issuerLogo} alt={`${view.payee || 'Issuer'} logo`} className="block h-auto w-auto max-h-16 max-w-[220px] object-contain" />
            ) : (
              <div className="text-lg font-bold">{view.payee || 'Seller'}</div>
            )}
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[var(--text-secondary)]">From</span>
            <span>{view.payee || 'Seller'}</span>
          </div>
          {view.dueDate && (
            <div className="flex justify-between text-sm">
              <span className="text-[var(--text-secondary)]">Due</span>
              <span>{view.dueDate}</span>
            </div>
          )}
          {view.description && <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{view.description}</p>}
          <table className="w-full text-sm">
            <tbody>
              {view.items.map((i, k) => (
                <tr key={k} className="border-t border-[var(--border-color)]">
                  <td className="py-2">{i.desc || 'Item'}</td>
                  <td className="py-2 text-right">{qtyText(i.qty)} × {usd(i.price)}</td>
                </tr>
              ))}
              <tr className="border-t border-[var(--border-color)]"><td className="py-2">Subtotal</td><td className="py-2 text-right">{usd(view.subtotal)}</td></tr>
              <tr><td className="py-1 text-[var(--text-secondary)]">Platform fee ({PLATFORM_FEE_PERCENT_LABEL})</td><td className="py-1 text-right">{usd(view.fee)}</td></tr>
              <tr className="font-semibold"><td className="py-2">Total ({view.currency})</td><td className="py-2 text-right">{usd(view.total)}</td></tr>
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              Status:{' '}
              <span className="font-medium">{paid || view.paidBy ? 'Paid' : view.status.replace(/_/g, ' ')}</span>
            </span>
            {view.paidBy === 'agent' && (
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ background: '#CCEFEC', color: '#0D6B63', border: '1px solid rgba(20,184,166,0.45)' }}
                data-testid="agent-chip"
              >
                Agent
              </span>
            )}
            {view.network === 'testnet' && (
              <span
                className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{ color: '#7A4A00', border: '1px solid #D4A017', background: 'rgba(212,160,23,0.12)' }}
                data-testid="testnet-pill"
              >
                Testnet
              </span>
            )}
          </div>
          {view.network === 'testnet' && (
            <p className="text-xs text-[var(--text-3)]" data-testid="testnet-funds-note">
              Test funds. No real value.
            </p>
          )}
          {view.payable && !paid && invoiceForButton ? (
            <PayInvoiceButton invoice={invoiceForButton} onPaid={() => setPaid(true)} xrpAvailable={view.xrpAvailable === true} />
          ) : (
            !paid && view.paidBy !== 'agent' && (
              <p className="text-sm text-[var(--text-muted)]">
                {view.expired ? 'This checkout session has expired.' : 'This invoice is not open for payment.'}
              </p>
            )
          )}
          {view.payable && !paid && view.fiatAvailable && (
            <FiatPayBox invoiceId={view.id} token={token} totalUsd={view.total} />
          )}
          {view.payable && !paid && view.btcAvailable && (
            <BtcPayBox invoiceId={view.id} token={token} onPaid={() => setPaid(true)} />
          )}
          {!paid && fiatHint === 'success' && view.payable && (
            <p className="text-xs text-[var(--text-secondary)]">
              USD payment submitted. Bank ACH transfers can take 1–4 business days to clear; card payments confirm within seconds.
            </p>
          )}
          {!paid && fiatHint === 'canceled' && view.payable && (
            <p className="text-xs text-[var(--text-secondary)]">USD checkout canceled. You can still pay below.</p>
          )}
          {view.payable && !paid && (
            <ExchangePayBox
              invoiceId={view.id}
              token={token}
              receiver={view.receiver}
              destinationTag={view.destinationTag}
              amountUsd={view.total}
              xrpAvailable={view.xrpAvailable === true}
              onPaid={(payer) => {
                setPaid(true);
                const paidBy = payer === 'agent' || payer === 'human' ? payer : 'human';
                setView((v) => (v ? { ...v, paidBy, payable: false, status: 'paid_fee_due' } : v));
              }}
            />
          )}
          {paid && view.paidBy === 'agent' && (
            <div
              className="rounded-xl border p-3 text-sm space-y-1"
              style={{ borderColor: 'rgba(20,184,166,0.45)', background: 'rgba(20,184,166,0.08)' }}
              data-testid="paid-by-agent"
            >
              <div className="font-semibold text-[var(--text-primary)]">Paid by agent</div>
              <p className="text-xs text-[var(--text-secondary)]">
                An agent paid this invoice on the XRP Ledger. Payment verified.
              </p>
            </div>
          )}
          {paid && view.paidBy !== 'agent' && (
            <div className="space-y-2">
              <p className="text-sm text-green-500">Payment verified. Thank you!</p>
              {view.successUrl && (
                <a
                  href={view.successUrl}
                  className="inline-flex items-center px-4 py-2 rounded-full text-sm font-medium btn-primary transition"
                >
                  Continue to app
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Invoice document footer — bear + Powered By Ursa (spec-rev3). No wordmark. */}
      <PoweredByUrsa />
    </main>
  );
}
