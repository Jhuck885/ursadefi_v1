'use client';

import { useEffect, useState } from 'react';
import PayInvoiceButton from '@/components/invoice/PayInvoiceButton';
import ExchangePayBox from '@/components/invoice/ExchangePayBox';
import type { Invoice } from '@/types';
import { readAndStripPayToken, qtyText } from '@/lib/pay-link';

export type View = {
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

const usd = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '—' : `$${n.toFixed(2)}`);


// In-memory only (never storage): survives a remount/effect re-run after the fragment was stripped.
const tokenCache = new Map<string, string>();

export default function PayPageClient({
  invoiceId,
  demo,
}: {
  invoiceId: string;
  /** View-only /demo preview: render this fixture; no fragment read, no fetch. */
  demo?: { view: View; paid?: boolean };
}) {
  const [token, setToken] = useState<string | null>(demo ? 'demo' : null);
  const [view, setView] = useState<View | null>(demo?.view ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [paid, setPaid] = useState(Boolean(demo?.paid));

  useEffect(() => {
    if (demo) return;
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
    <main className="max-w-xl mx-auto px-4 py-10">
      <h1 className="text-2xl font-semibold mb-1">Pay invoice</h1>
      <p className="text-xs text-[var(--text-muted)] mb-2 break-all">{invoiceId}</p>
      <p className="text-xs text-[var(--text-muted)] mb-6">
        This link is private. Don&apos;t share or post it: anyone with it can view and pay this invoice.
      </p>

      {err && <div className="rounded-xl border border-red-900/50 p-4 text-sm text-red-400">{err}</div>}
      {!err && !view && <div className="text-sm text-[var(--text-muted)]">Loading…</div>}

      {view && (
        <div className="rounded-2xl border border-[var(--border-color)] p-5 space-y-4">
          <div className="pb-1">
            {view.issuerLogo && /^data:image\/(png|jpe?g|gif|webp);base64,/.test(view.issuerLogo) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={view.issuerLogo} alt={`${view.payee || 'Issuer'} logo`} className="block h-auto w-auto max-h-16 max-w-[220px] object-contain" />
            ) : (
              <div className="text-lg font-bold">{view.payee || 'UrsaDeFi user'}</div>
            )}
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-[var(--text-secondary)]">From</span>
            <span>{view.payee || 'UrsaDeFi user'}</span>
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
              <tr><td className="py-1 text-[var(--text-secondary)]">Platform fee (1%)</td><td className="py-1 text-right">{usd(view.fee)}</td></tr>
              <tr className="font-semibold"><td className="py-2">Total ({view.currency})</td><td className="py-2 text-right">{usd(view.total)}</td></tr>
            </tbody>
          </table>
          <div className="text-sm">
            Status: <span className="font-medium">{paid ? 'Paid' : view.status.replace(/_/g, ' ')}</span>
          </div>
          {view.payable && !paid && invoiceForButton ? (
            <PayInvoiceButton invoice={invoiceForButton} onPaid={() => setPaid(true)} demoPreview={!!demo} />
          ) : (
            !paid && <p className="text-sm text-[var(--text-muted)]">This invoice is not open for payment.</p>
          )}
          {view.payable && !paid && (
            <ExchangePayBox
              invoiceId={view.id}
              token={token}
              receiver={view.receiver}
              destinationTag={view.destinationTag}
              xrpAmount={view.xrpAmount}
              onPaid={() => setPaid(true)}
              demoPreview={!!demo}
            />
          )}
          {paid && <p className="text-sm text-green-500">Payment verified on the XRP Ledger. Thank you!</p>}
        </div>
      )}

      <p className="text-center text-xs text-[var(--text-muted)] mt-10">
        {/* Plain link to the homepage: never carries the token; no referrer is sent. */}
        <a href="https://www.ursadefi.com/" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline">
          Invoiced with UrsaDeFi
        </a>
      </p>
    </main>
  );
}
