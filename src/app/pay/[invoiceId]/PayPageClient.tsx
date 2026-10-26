'use client';

import { useEffect, useState } from 'react';
import PayInvoiceButton from '@/components/invoice/PayInvoiceButton';
import ExchangePayBox from '@/components/invoice/ExchangePayBox';
import type { Invoice } from '@/types';
import { readAndStripPayToken, qtyText } from '@/lib/pay-link';
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react';
import { fmtUsd, statusChip } from '@/lib/format-display';
import BrandMark from '@/components/layout/BrandMark';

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
};

// Display only (§0.1): $ + thousands separators + 2 decimals.
const usd = (n: number | null | undefined) => fmtUsd(n);


// In-memory only (never storage): survives a remount/effect re-run after the fragment was stripped.
const tokenCache = new Map<string, string>();

export default function PayPageClient({ invoiceId }: { invoiceId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [paid, setPaid] = useState(false);

  useEffect(() => {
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
        setView(d.invoice as View);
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
        } as unknown as Invoice)
      : null;

  return (
    <main className="mx-auto max-w-[560px] px-4 pb-24 pt-12 min-[601px]:px-6 min-[601px]:pb-[120px] min-[601px]:pt-[72px]">
      <h1 className="mb-1 text-[32px] font-semibold leading-10 tracking-[-0.022em]">Pay invoice</h1>
      <p className="mb-4 break-all font-mono text-[13px] leading-5 text-[var(--text-3)]">{invoiceId}</p>
      <p className="mb-6 flex items-start gap-2 text-sm leading-5 text-[var(--text-2)]">
        <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        This link is private. Don&apos;t share or post it: anyone with it can view and pay this invoice.
      </p>

      {err && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--r-md)] border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3.5 text-sm font-medium leading-5 text-[var(--danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          {err}
        </div>
      )}
      {!err && !view && <div className="text-sm text-[var(--text-2)]" role="status">Loading…</div>}

      {view && (
        <div className="g-card space-y-4 text-[15px] leading-[22px]">
          <div className="pb-1">
            {view.issuerLogo && /^data:image\/(png|jpe?g|gif|webp);base64,/.test(view.issuerLogo) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={view.issuerLogo} alt={`${view.payee || 'Issuer'} logo`} className="block h-auto w-auto max-h-16 max-w-[220px] object-contain" />
            ) : (
              <div className="text-lg font-semibold leading-7 text-[var(--text)]">{view.payee || 'UrsaDeFi user'}</div>
            )}
          </div>
          <div className="flex justify-between gap-4 text-sm leading-5">
            <span className="text-[var(--text-2)]">From</span>
            <span className="text-right text-[var(--text)]">{view.payee || 'UrsaDeFi user'}</span>
          </div>
          {view.dueDate && (
            <div className="flex justify-between gap-4 text-sm leading-5">
              <span className="text-[var(--text-2)]">Due</span>
              <span className="text-right tabular-nums text-[var(--text)]">{view.dueDate}</span>
            </div>
          )}
          {view.description && <p className="text-sm leading-5 text-[var(--text-2)] whitespace-pre-wrap">{view.description}</p>}
          <table className="w-full text-sm leading-5 tabular-nums">
            <tbody>
              {view.items.map((i, k) => (
                <tr key={k} className="border-t border-[var(--border)]">
                  <td className="py-2 pr-3">{i.desc || 'Item'}</td>
                  <td className="py-2 text-right whitespace-nowrap">{qtyText(i.qty)} × {usd(i.price)}</td>
                </tr>
              ))}
              <tr className="border-t border-[var(--border)]"><td className="py-2 text-[var(--text-2)]">Subtotal</td><td className="py-2 text-right">{usd(view.subtotal)}</td></tr>
              <tr><td className="py-1 text-[var(--text-2)]">Platform fee (1%)</td><td className="py-1 text-right">{usd(view.fee)}</td></tr>
              <tr className="border-t border-[var(--border)] text-base font-semibold"><td className="py-2">Total ({view.currency})</td><td className="py-2 text-right">{usd(view.total)}</td></tr>
            </tbody>
          </table>
          {(() => {
            // Display only (§0.2): "Status" + sentence-case chip.
            const chip = paid ? { label: 'Paid', tone: 'success' as const } : statusChip(view.status);
            return (
              <div className="flex items-center gap-2 text-sm leading-5">
                <span className="text-[var(--text-2)]">Status</span>
                <span className={`chip chip--${chip.tone}`}>{chip.label}</span>
              </div>
            );
          })()}
          {view.payable && !paid && invoiceForButton ? (
            <PayInvoiceButton invoice={invoiceForButton} onPaid={() => setPaid(true)} primary />
          ) : (
            !paid && <p className="text-sm text-[var(--text-2)]">This invoice is not open for payment.</p>
          )}
          {view.payable && !paid && (
            <ExchangePayBox
              invoiceId={view.id}
              token={token}
              receiver={view.receiver}
              destinationTag={view.destinationTag}
              xrpAmount={view.xrpAmount}
              onPaid={() => setPaid(true)}
            />
          )}
          {paid && (
            <div role="status" className="status-box flex items-start gap-2">
              <CheckCircle2 className="mt-[3px] h-4 w-4 flex-none" aria-hidden="true" />
              Payment verified on the XRP Ledger. Thank you!
            </div>
          )}
        </div>
      )}

      <p className="mt-12 text-center text-[13px] leading-5 text-[var(--text-3)]">
        {/* Plain link to the homepage: never carries the token; no referrer is sent. */}
        <a
          href="https://www.ursadefi.com/"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="inline-flex items-center gap-2 rounded-[var(--r-sm)] text-[var(--text-3)] transition-colors hover:text-[var(--text)]"
        >
          <span aria-hidden="true" className="inline-flex">
            <BrandMark className="h-4 w-4" style={{ backgroundColor: 'currentColor' }} />
          </span>
          Invoiced with UrsaDeFi
        </a>
      </p>
    </main>
  );
}
