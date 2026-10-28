'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { XAMAN_NO_TAG_NOTE, EXCHANGE_NO_TAG_NOTE, EXCHANGE_STEPS_TITLE, EXCHANGE_TAG_HINT, EXCHANGE_TAG_LABEL, STAY_SAFE_TITLE, STAY_SAFE_TIPS, exchangeStepsFor, exchangeRlusdNoteFor } from '@/lib/exchange-copy';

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

/** Automatic checks: on open, then about every 10s while the tab is visible, up to 15 times
 * (~2.5 min). Capped so auto traffic stays ≤ PAY_CHECK_LIMIT.max − 5 and the manual
 * "Check for payment" button is never locked out (20 / 600s per IP+invoice). */
export const AUTO_CHECK_MS = 10_000;
export const AUTO_CHECK_MAX = 15;

export type CheckReply = { paid?: boolean; reason?: string; shortfall?: { asset: string; received: string; receivedUsd: number; shortUsd: number; price?: number } };
/** Payer-facing message for a not-yet-paid result.
 * `autoChecking: false` after the auto-check cap — do not claim the page keeps checking. */
export function checkMessage(d: CheckReply, opts?: { autoChecking?: boolean }): string {
  const auto = opts?.autoChecking !== false;
  const keep = auto
    ? 'this page keeps checking automatically.'
    : 'Press Check for payment to look again.';
  const keepThin = auto
    ? 'this page keeps checking.'
    : 'Press Check for payment to look again.';
  const s = d.shortfall;
  if (d.reason === 'underpaid' && s) {
    const what = s.asset === 'XRP' ? `${s.received} XRP (worth $${s.receivedUsd.toFixed(2)} at the on-ledger price${s.price ? ` of $${s.price.toFixed(4)}` : ''} when it was validated)` : `${s.received} RLUSD`;
    return `Received ${what}, short $${s.shortUsd.toFixed(2)}. Underpayments aren't counted as paid; contact the invoice sender to settle the difference.`;
  }
  if (d.reason === 'underpaid') return 'A payment with this tag was found, but it is less than the amount due.';
  if (d.reason && /too thin/.test(d.reason)) {
    return `An XRP payment with this tag was found. The XRP market was too thin at that moment to value it automatically yet; ${keepThin} For a fixed amount, pay in RLUSD (recommended).`;
  }
  if (d.reason && /ledger price/.test(d.reason)) {
    return `An XRP payment with this tag was found. Its value is being checked against the XRP Ledger price; ${keep}`;
  }
  if (d.reason === 'only RLUSD or XRP payments are accepted') return 'A payment with this tag was found, but only RLUSD or XRP payments are accepted.';
  return `No matching payment found yet. Exchanges can take a few minutes; ${keep}`;
}

/**
 * Receiving address + DestinationTag for exchange payers. The ledger is checked automatically while
 * this box is open (and on "Check for payment"): the server to scan the receiver's validated ledger history for this tag (token-scoped, rate limited).
 */
export default function ExchangePayBox({
  invoiceId,
  token,
  receiver,
  destinationTag,
  amountUsd,
  onPaid,
  autoCheck = true,
  /** When false (XRP quote refused), exchange steps/note are RLUSD-only. Default true keeps XRP copy (owner card / normal pay). */
  xrpAvailable = true,
}: {
  invoiceId: string;
  token: string | null | undefined;
  receiver: string;
  destinationTag: number | null | undefined;
  /** Invoice total in USD; exchange instructions quote RLUSD 1:1 (and XRP when offered). */
  amountUsd: number | null | undefined;
  onPaid?: (payer?: 'agent' | 'human' | null) => void;
  /** Check the ledger automatically while open (default on). */
  autoCheck?: boolean;
  xrpAvailable?: boolean;
}) {
  const offerXrp = xrpAvailable === true;
  const steps = exchangeStepsFor(offerXrp);
  const rlusdNote = exchangeRlusdNoteFor(offerXrp);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const doneRef = useRef(false);
  /** False after AUTO_CHECK_MAX so pending copy stops claiming the page keeps checking. */
  const autoCheckingRef = useRef(autoCheck !== false);
  // Callers pass inline callbacks; keep the latest in a ref so the auto-check timer isn't reset on re-render.
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  const check = useCallback(async (auto = false) => {
    if (!token || doneRef.current) return;
    if (!auto) setBusy(true);
    if (!auto) setMsg(null);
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
        doneRef.current = true;
        setMsg('Payment found and verified on the XRP Ledger. This invoice is paid.');
        const p = d.payer === 'agent' || d.payer === 'human' ? d.payer : null;
        onPaidRef.current?.(p);
      } else if (res.ok) {
        setMsg(checkMessage(d, { autoChecking: autoCheckingRef.current }));
      } else {
        if (res.status === 404 || res.status === 409) doneRef.current = true; // not payable: stop auto checks
        if (!auto || res.status !== 429) setMsg(res.status === 429 ? 'Too many checks. Try again in a few minutes.' : d.error || 'Could not check right now.');
      }
    } catch {
      if (!auto) setMsg('Could not check right now.');
    } finally {
      if (!auto) setBusy(false);
    }
  }, [invoiceId, token]);

  useEffect(() => {
    if (!token || !destinationTag || !receiver || autoCheck === false) return;
    autoCheckingRef.current = true;
    let n = 0;
    const tick = () => {
      if (doneRef.current || n >= AUTO_CHECK_MAX) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      n += 1;
      if (n >= AUTO_CHECK_MAX) autoCheckingRef.current = false;
      void check(true);
    };
    tick();
    const id = setInterval(tick, AUTO_CHECK_MS);
    return () => clearInterval(id);
  }, [token, destinationTag, receiver, autoCheck, check]);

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
          {steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
        <p className="text-xs text-amber-500 mt-1">{EXCHANGE_NO_TAG_NOTE}</p>
      </div>
      <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-2" data-testid="stay-safe">
        <div className="text-xs font-semibold text-[var(--text-primary)]">{STAY_SAFE_TITLE}</div>
        <ul className="list-disc pl-5 text-xs text-[var(--text-secondary)] space-y-0.5 mt-1">
          {STAY_SAFE_TIPS.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        {rlusdNote}
        {amountUsd ? <> Amount: <span className="font-mono">{amountUsd.toFixed(2)} RLUSD</span><CopyButton value={amountUsd.toFixed(2)} label="amount" /></> : null}
      </p>
      {token && (
        <button
          type="button"
          onClick={() => check(false)}
          disabled={busy}
          className="px-4 py-1.5 text-xs font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] rounded-full transition disabled:opacity-50"
          data-testid="check-payment"
        >
          {busy ? 'Checking…' : 'Check for payment'}
        </button>
      )}
      {msg && <p className="text-xs text-[var(--text-secondary)]" data-testid="check-msg">{msg}</p>}
    </div>
  );
}
