'use client';

import { useState } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import CopyButton from '@/components/ui/CopyButton';
import { XAMAN_NO_TAG_NOTE_SCREEN, EXCHANGE_NO_TAG_NOTE, EXCHANGE_STEPS, EXCHANGE_STEPS_TITLE, EXCHANGE_TAG_HINT, EXCHANGE_TAG_LABEL, EXCHANGE_XRP_NOTE, STAY_SAFE_TITLE, STAY_SAFE_TIPS } from '@/lib/exchange-copy';

/**
 * Receiving address + DestinationTag for exchange payers, and "Check for payment", which asks the
 * server to scan the receiver's validated ledger history for this tag (token-scoped, rate limited).
 */
export default function ExchangePayBox({
  invoiceId,
  token,
  receiver,
  destinationTag,
  xrpAmount,
  onPaid,
}: {
  invoiceId: string;
  token: string | null | undefined;
  receiver: string;
  destinationTag: number | null | undefined;
  xrpAmount: number | null | undefined;
  onPaid?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!destinationTag || !receiver) return null;

  const check = async () => {
    if (!token) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/pay/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ invoiceId, token }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.paid) {
        setMsg('Payment found and verified on the XRP Ledger.');
        onPaid?.();
      } else if (res.ok) {
        setMsg(d.reason === 'underpaid' ? 'A payment with this tag was found, but it is less than the amount due.' : 'No matching payment found yet. Exchanges can take a few minutes; try again shortly.');
      } else {
        setMsg(res.status === 429 ? 'Too many checks. Try again in a few minutes.' : d.error || 'Could not check right now.');
      }
    } catch {
      setMsg('Could not check right now.');
    } finally {
      setBusy(false);
    }
  };

  // Display only: bold the note's first sentence; the text itself is unchanged.
  const firstStop = XAMAN_NO_TAG_NOTE_SCREEN.indexOf('? ');
  const noteHead = firstStop > 0 ? XAMAN_NO_TAG_NOTE_SCREEN.slice(0, firstStop + 1) : XAMAN_NO_TAG_NOTE_SCREEN;
  const noteTail = firstStop > 0 ? XAMAN_NO_TAG_NOTE_SCREEN.slice(firstStop + 1) : '';

  return (
    <div className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-[22px] space-y-4" data-testid="exchange-pay">
      <p className="flex gap-2 text-[var(--success)]">
        <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        <span><strong className="font-semibold">{noteHead}</strong>{noteTail}</span>
      </p>
      <div>
        <div className="text-[13px] leading-5 font-medium text-[var(--text-2)]">Receiving address</div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[13px] break-all text-[var(--text)]">{receiver}</span>
          <CopyButton value={receiver} ariaLabel="Copy receiving address" />
        </div>
      </div>
      <div>
        <div className="text-[13px] leading-5 font-medium text-[var(--text-2)]">{EXCHANGE_TAG_LABEL}</div>
        <div className="mt-1 flex items-center gap-2">
          <span className="font-mono text-xl font-bold tabular-nums text-[var(--text)]">{destinationTag}</span>
          <CopyButton value={String(destinationTag)} ariaLabel="Copy destination tag" />
        </div>
        <p className="text-[13px] leading-5 text-[var(--text-2)] mt-1">{EXCHANGE_TAG_HINT}</p>
      </div>
      <div>
        <div className="text-[13px] leading-5 font-semibold text-[var(--text)]">{EXCHANGE_STEPS_TITLE}</div>
        <ol className="list-decimal pl-5 text-[13px] leading-5 text-[var(--text-2)] space-y-0.5 mt-1">
          {EXCHANGE_STEPS.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="mt-3 flex gap-2 text-[13px] leading-5 font-medium text-[var(--warning)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          <span>{EXCHANGE_NO_TAG_NOTE}</span>
        </p>
      </div>
      <div className="rounded-[var(--r-md)] border border-[var(--warning-border)] bg-[var(--warning-soft)] p-3" data-testid="stay-safe">
        <div className="text-[13px] leading-5 font-semibold text-[var(--text)]">{STAY_SAFE_TITLE}</div>
        <ul className="list-disc pl-5 text-[13px] leading-5 text-[var(--text)] space-y-0.5 mt-1">
          {STAY_SAFE_TIPS.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>
      <p className="text-[13px] leading-5 text-[var(--text-2)]">
        {EXCHANGE_XRP_NOTE}
        {xrpAmount ? <> Amount: <span className="font-mono font-semibold text-[var(--text)]">{xrpAmount.toFixed(6)} XRP</span>.</> : null}
      </p>
      {token && (
        <button
          type="button"
          onClick={check}
          disabled={busy}
          aria-busy={busy ? true : undefined}
          className="btn btn-sm btn-secondary"
        >
          {busy && <span className="spinner" aria-hidden="true" />}
          Check for payment
        </button>
      )}
      {msg && <p className="text-[13px] leading-5 text-[var(--text-2)]" role="status">{msg}</p>}
    </div>
  );
}
