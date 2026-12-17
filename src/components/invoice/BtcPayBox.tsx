'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Bitcoin, Copy, Check, RefreshCw } from 'lucide-react';

type Quote = {
  address: string;
  network: 'mainnet' | 'testnet';
  sats: number;
  btcAmount: string;
  rateUsd: number;
  expiresAt: string;
  bip21Uri: string;
  confirmationsRequired: number;
};

export default function BtcPayBox({
  invoiceId,
  token,
  onPaid,
}: {
  invoiceId: string;
  token: string | null;
  onPaid?: () => void;
}) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<'addr' | 'amt' | null>(null);
  const doneRef = useRef(false);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;

  const loadQuote = async () => {
    if (!token || loading) return;
    setLoading(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch('/api/pay/btc-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ invoiceId, token }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(d?.error || 'Could not generate Bitcoin quote.');
      } else {
        setQuote(d as Quote);
      }
    } catch {
      setErr('Could not generate Bitcoin quote.');
    } finally {
      setLoading(false);
    }
  };

  const checkPayment = useCallback(
    async (auto = false) => {
      if (!token || !quote || doneRef.current) return;
      if (!auto) setChecking(true);
      try {
        const res = await fetch('/api/pay/btc-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          referrerPolicy: 'no-referrer',
          body: JSON.stringify({ invoiceId, token }),
        });
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.paid) {
          doneRef.current = true;
          setMsg('Bitcoin payment confirmed. Thank you!');
          onPaidRef.current?.();
        } else if (res.ok && d.pending) {
          setMsg(d.reason || 'Bitcoin transaction detected; waiting for confirmation…');
        } else if (res.ok && d.reason === 'underpaid') {
          setErr(`Received ${d.receivedSats} sats; short by ${d.shortSats} sats.`);
        } else if (!auto) {
          setMsg(d.reason || d.error || 'No confirmed Bitcoin payment found yet.');
        }
      } catch {
        if (!auto) setErr('Could not check Bitcoin payment right now.');
      } finally {
        if (!auto) setChecking(false);
      }
    },
    [invoiceId, quote, token],
  );

  useEffect(() => {
    if (!quote || doneRef.current) return;
    let count = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible' || doneRef.current || count >= 12) return;
      count++;
      void checkPayment(true);
    }, 15_000);
    return () => clearInterval(timer);
  }, [checkPayment, quote]);

  const copy = async (kind: 'addr' | 'amt', val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    } catch {}
  };

  return (
    <div className="rounded-xl border border-[var(--border-color)] p-4 space-y-3" data-testid="btc-pay-box">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-medium flex items-center gap-2">
          <Bitcoin className="w-4 h-4 text-amber-500" />
          Pay with Bitcoin (BTC · 0% Fee)
        </div>
        {!quote && (
          <button
            type="button"
            onClick={loadQuote}
            disabled={!token || loading}
            className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition disabled:opacity-50"
          >
            {loading ? 'Loading…' : 'Show BTC Address'}
          </button>
        )}
      </div>

      {quote && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <div className="p-2.5 rounded-xl bg-white shrink-0">
              <QRCodeSVG value={quote.bip21Uri} size={136} />
            </div>
            <div className="space-y-2 text-xs w-full min-w-0">
              <div>
                <span className="text-[var(--text-secondary)]">Send exact amount ({quote.network}):</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <code className="font-mono text-sm font-semibold">{quote.btcAmount} BTC</code>
                  <button
                    type="button"
                    onClick={() => copy('amt', quote.btcAmount)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border-color)] text-[11px]"
                  >
                    {copied === 'amt' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied === 'amt' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {quote.sats.toLocaleString()} sats · 1 BTC = ${quote.rateUsd.toLocaleString()} · {quote.confirmationsRequired} conf required
                </div>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">To Bitcoin address:</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <code className="font-mono text-[11px] break-all">{quote.address}</code>
                  <button
                    type="button"
                    onClick={() => copy('addr', quote.address)}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--border-color)] text-[11px]"
                  >
                    {copied === 'addr' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied === 'addr' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => checkPayment(false)}
              disabled={checking}
              className="px-4 py-2 rounded-full text-xs font-medium btn-primary transition disabled:opacity-50"
            >
              {checking ? 'Checking…' : 'Check BTC payment'}
            </button>
            <button
              type="button"
              onClick={loadQuote}
              disabled={loading}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] transition disabled:opacity-50"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh quote
            </button>
            <span className="text-[11px] text-[var(--text-muted)]">
              Expires {new Date(quote.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>
      )}

      {msg && <p className="text-xs text-[var(--text-secondary)]">{msg}</p>}
      {err && (
        <p className="text-xs text-[var(--danger)]" role="alert">
          {err}
        </p>
      )}
    </div>
  );
}
