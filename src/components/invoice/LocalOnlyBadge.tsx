'use client';

import { useState } from 'react';
import type { Invoice } from '@/types';
import { api } from '@/lib/data-client';

/** Persistent marker for invoices that only exist in this browser (cloud save failed), with Retry. */
export default function LocalOnlyBadge({ invoice }: { invoice: Invoice }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const retry = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await api.createInvoice({
      id: invoice.id,
      from_name: invoice.from,
      to_name: invoice.to,
      items: invoice.items,
      total: invoice.total,
      xrp_amount: invoice.xrpAmount,
      due_date: invoice.dueDate,
      description: invoice.description,
      // receiver is set by the server to your connected wallet
    });
    setBusy(false);
    if (error) setMsg(error);
    else window.dispatchEvent(new Event('invoices-updated'));
  };
  return (
    <div className="mt-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-xs" data-testid="local-only">
      <span className="font-semibold text-amber-600">Saved on this device only</span>
      <span className="text-[var(--text-secondary)]">, not sent to your account. No payment link or destination tag yet.</span>
      <button type="button" onClick={retry} disabled={busy} className="ml-2 px-3 py-0.5 rounded-full border border-amber-500/60 hover:bg-amber-500/20 disabled:opacity-50">
        {busy ? 'Saving…' : 'Retry save'}
      </button>
      {msg && <div className="mt-1 text-red-500">{msg}</div>}
    </div>
  );
}
