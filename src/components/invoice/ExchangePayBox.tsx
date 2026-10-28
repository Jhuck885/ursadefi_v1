'use client';

import { useEffect, useRef, useState } from 'react';
import { XAMAN_NO_TAG_NOTE, EXCHANGE_NO_TAG_NOTE, EXCHANGE_STEPS, EXCHANGE_STEPS_TITLE, EXCHANGE_TAG_HINT, EXCHANGE_TAG_LABEL, EXCHANGE_XRP_NOTE, STAY_SAFE_TITLE, STAY_SAFE_TIPS } from '@/lib/exchange-copy';

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {}
      }}
      className="ml-2 px-2 py-0.5 text-xs border border-[var(--border-color)] rounded-full hover:bg-[var(--bg-secondary)]"
      aria-label={`Copy ${label}`}
    >
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

/**
 * Receiving address + DestinationTag for exchange payers, and "Check for payment", which asks the
 * server to scan the receiver's validated ledger history for this tag (token-scoped, rate limited).
 * Batch 2: also auto-checks about every 10s while the box is mounted.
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
  onPaid?: (payer?: 'agent' | 'human' | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const busyRef = useRef(false);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const AUTO_CHECK_MS = 10_000;

  const check = async () => {
    if (!token) return;
    setBusy(true);
    busyRef.current = true;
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
        const p = d.payer === 'agent' || d.payer === 'human' ? d.payer : null;
        onPaidRef.current?.(p);
      } else if (res.ok) {
        setMsg(d.reason === 'underpaid' ? 'A payment with this tag was found, but it is less than the amount due.' : 'No matching payment found yet. Exchanges can take a few minutes; try again shortly.');
      } else {
        setMsg(res.status === 429 ? 'Too many checks. Try again in a few minutes.' : d.error || 'Could not check right now.');
      }
    } catch {
      setMsg('Could not check right now.');
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  };

  useEffect(() => {
    if (!token || !destinationTag || !receiver) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled || busyRef.current) return;
      try {
        const res = await fetch('/api/pay/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          referrerPolicy: 'no-referrer',
          body: JSON.stringify({ invoiceId, token }),
        });
        const d = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && d.paid) {
          setMsg('Payment found and verified on the XRP Ledger.');
          const p = d.payer === 'agent' || d.payer === 'human' ? d.payer : null;
          onPaidRef.current?.(p);
        }
      } catch {
        /* quiet on auto-check errors */
      }
    };
    const id = window.setInterval(tick, AUTO_CHECK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [token, destinationTag, receiver, invoiceId]);

  if (!destinationTag || !receiver) return null;

  return (
    <div className="rounded-xl border border-[var(--border-color)] p-4 text-sm space-y-2" data-testid="exchange-pay">
      <p className="text-xs text-emerald-500">{XAMAN_NO_TAG_NOTE}</p>
      <div>
        <div className="text-[var(--text-secondary)] text-xs">Receiving address</div>
        <div className="font-mono text-xs break-all">
          {receiver}
          <CopyButton value={receiver} label="receiving address" />
        </div>
      </div>
      <div>
        <div className="text-[var(--text-secondary)] text-xs">{EXCHANGE_TAG_LABEL}</div>
        <div className="font-mono text-base font-semibold">
          {destinationTag}
          <CopyButton value={String(destinationTag)} label="destination tag" />
        </div>
        <p className="text-xs text-[var(--text-secondary)] mt-1">{EXCHANGE_TAG_HINT}</p>
      </div>
      <div>
        <div className="text-xs font-semibold text-[var(--text-primary)]">{EXCHANGE_STEPS_TITLE}</div>
        <ol className="list-decimal pl-5 text-xs text-[var(--text-secondary)] space-y-0.5 mt-1">
          {EXCHANGE_STEPS.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="text-xs text-amber-500 mt-1">{EXCHANGE_NO_TAG_NOTE}</p>
      </div>
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2" data-testid="stay-safe">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{STAY_SAFE_TITLE}</div>
        <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)] space-y-0.5 mt-1">
          {STAY_SAFE_TIPS.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        {EXCHANGE_XRP_NOTE}
        {xrpAmount ? <> Amount: <span className="font-mono">{xrpAmount.toFixed(6)} XRP</span>.</> : null}
      </p>
      {token && (
        <button
          type="button"
          onClick={check}
          disabled={busy}
          className="px-4 py-1.5 text-xs font-medium border border-[var(--border-color)] rounded-full hover:bg-[var(--bg-secondary)] disabled:opacity-60"
          data-testid="check-payment"
        >
          {busy ? 'Checking…' : 'Check for payment'}
        </button>
      )}
      {msg && <p className="text-xs text-[var(--text-secondary)]" data-testid="check-msg">{msg}</p>}
    </div>
  );
}
