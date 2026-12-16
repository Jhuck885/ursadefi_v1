'use client';

import { useState } from 'react';
import { CreditCard, Landmark } from 'lucide-react';

/**
 * Native USD Checkout rail (Cards, Apple Pay, and ACH Direct Debit) via Stripe Checkout.
 * Shown only when server `fiatAvailable` is true.
 */
export default function FiatPayBox({
  invoiceId,
  token,
  totalUsd,
}: {
  invoiceId: string;
  token: string | null;
  totalUsd: number | null;
}) {
  const [busy, setBusy] = useState<'ach' | 'card' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const startFiat = async (method: 'ach' | 'card') => {
    if (!token || busy) return;
    setBusy(method);
    setErr(null);
    try {
      const res = await fetch('/api/pay/fiat-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ invoiceId, token, method }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        setErr(data?.error || 'Could not start USD checkout right now.');
        setBusy(null);
        return;
      }
      window.location.assign(String(data.url));
    } catch {
      setErr('Could not start USD checkout right now.');
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-color)] p-4 space-y-3" data-testid="fiat-pay-box">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-medium">Pay in USD (Bank or Card)</div>
        {totalUsd != null && Number.isFinite(totalUsd) && (
          <span className="text-xs text-[var(--text-secondary)]">${totalUsd.toFixed(2)} USD</span>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => startFiat('ach')}
          disabled={!token || busy !== null}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition disabled:opacity-50"
        >
          <Landmark className="w-4 h-4" />
          {busy === 'ach' ? 'Redirecting…' : 'Bank ACH (Low Fee)'}
        </button>
        <button
          type="button"
          onClick={() => startFiat('card')}
          disabled={!token || busy !== null}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition disabled:opacity-50"
        >
          <CreditCard className="w-4 h-4" />
          {busy === 'card' ? 'Redirecting…' : 'Card / Apple Pay'}
        </button>
      </div>
      {err && (
        <p className="text-xs text-[var(--danger)]" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
