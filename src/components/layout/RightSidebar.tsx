'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Invoice } from '@/types';
import { api } from '@/lib/data-client';
import CreateInvoiceButton from '@/components/layout/CreateInvoiceButton';
import { useWallet } from '@/context/WalletContext';
import { isDemoWallet } from '@/lib/demo';
import { PLATFORM_FEE_PERCENT_LABEL } from '@/lib/constants';

type Quotes = { xrp: { usd: number } | null } | null;

/** One shared poll of our own /api/quotes/crypto (XRPL on-ledger price, cached) for the cards. */
let shared: { at: number; p: Promise<Quotes> } | null = null;
function loadQuotes(): Promise<Quotes> {
  if (shared && Date.now() - shared.at < 30_000) return shared.p;
  const p = fetch('/api/quotes/crypto')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  shared = { at: Date.now(), p };
  return p;
}

function useQuotes() {
  const [q, setQ] = useState<Quotes>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const run = () => loadQuotes().then((v) => { if (live) { setQ(v); setLoading(false); } });
    run();
    const id = setInterval(run, 60000);
    return () => { live = false; clearInterval(id); };
  }, []);
  return { q, loading };
}

/** XRP/USD from the XRP Ledger (XRP/RLUSD AMM + order book). Nothing without a ledger source is shown. */
const XRPPriceCard = () => {
  const { q, loading } = useQuotes();
  const price = q?.xrp?.usd ?? null;
  return (
    <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
      <div className="text-sm text-[var(--text-secondary)] mb-1">XRP</div>
      <div className="text-2xl font-bold text-[var(--text-primary)]">
        {loading ? <span className="text-sm text-[var(--text-secondary)]">Loading...</span> : price != null ? `$${price.toFixed(4)}` : '$—.--'}
      </div>
      <div className="text-xs text-[var(--text-secondary)] mt-1">XRPL on-ledger price</div>
    </div>
  );
};

/** Indicative USD -> XRP at the XRPL on-ledger price. */
const ConvertCard = () => {
  const [usd, setUsd] = useState('100');
  const { q } = useQuotes();
  const xrpUsd = q?.xrp?.usd ?? null;
  const amount = parseFloat(usd) || 0;
  const xrpOut = xrpUsd && xrpUsd > 0 ? amount / xrpUsd : null;
  return (
    <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
      <div className="text-sm text-[var(--text-secondary)] mb-2">Convert (indicative)</div>
      <input
        type="number"
        min="0"
        step="0.01"
        value={usd}
        onChange={(e) => setUsd(e.target.value)}
        className="w-full mb-3 bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm"
        placeholder="USD"
      />
      <div className="flex justify-between text-sm">
        <span className="text-[var(--text-muted)]">≈ XRP</span>
        <span className="font-mono">{xrpOut != null ? xrpOut.toFixed(4) : '—'}</span>
      </div>
      <p className="text-[10px] text-[var(--text-muted)] mt-2 leading-relaxed">
        XRPL on-ledger price · not a guaranteed settle quote
      </p>
    </div>
  );
};

const OutstandingCard = () => {
  const [outstanding, setOutstanding] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const { wallet, isConnected } = useWallet();
  const demo = isDemoWallet(wallet?.address);

  const loadOutstanding = async () => {
    setLoading(true);

    let local: Invoice[] = [];
    try {
      local = JSON.parse(localStorage.getItem('invoices') || '[]');
    } catch {
      local = [];
    }

    if (local.length === 0) {
      setOutstanding([]);
      setLoading(false);
      return;
    }

    const localIds = new Set(local.map((i) => i.id));
    let merged = [...local];

    if (isConnected && wallet?.address && !demo) {
      try {
        const { data, error } = await api.listInvoices();

        if (!error && data) {
          const remote: Invoice[] = data
            .filter((row: any) => localIds.has(row.id))
            .map((row: any) => ({
              id: row.id,
              from: row.from_name || row.from || '',
              to: row.to_name || row.to || '',
              items: row.items || [{ desc: row.description || '', qty: 1, price: row.total || 0 }],
              total: Number(row.total) || 0,
              xrpAmount: Number(row.xrp_amount || row.xrpAmount) || 0,
              receiver: row.receiver || '',
              dueDate: row.due_date || row.dueDate || '',
              description: row.description || '',
              status: row.status || 'draft',
              created_at: row.created_at,
              user_id: row.wallet_address,
            }));

          const map = new Map<string, Invoice>();
          remote.forEach((inv) => map.set(inv.id, inv));
          local.forEach((inv) => {
            const existing = map.get(inv.id);
            map.set(inv.id, existing ? { ...existing, ...inv } : inv);
          });
          merged = Array.from(map.values());
        }
      } catch (err) {
        console.warn('Supabase outstanding fetch failed', err);
      }
    }

    const unpaid = merged
      .filter((inv) => {
        const s = (inv.status || 'draft').toLowerCase();
        return s !== 'paid' && s !== 'settled' && s !== 'minted' && s !== 'burned' && s !== 'paid_fee_due';
      })
      .sort((a, b) => {
        const da = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const db = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        return da - db;
      })
      .slice(0, 5);

    setOutstanding(unpaid);
    setLoading(false);
  };

  useEffect(() => {
    loadOutstanding();
    const handler = () => loadOutstanding();
    window.addEventListener('invoices-updated', handler);
    return () => window.removeEventListener('invoices-updated', handler);
  }, [wallet?.address, isConnected, demo]);

  const totalOutstanding = outstanding.reduce((sum, i) => sum + (Number(i.total) || 0), 0);

  if (loading) {
    return <p className="text-[var(--text-secondary)] mb-8 text-sm">Loading outstanding...</p>;
  }

  if (outstanding.length === 0) {
    return (
      <div className="mb-8">
        <p className="text-[var(--text-secondary)] text-sm">No outstanding invoices 🎉</p>
      </div>
    );
  }

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm text-[var(--text-secondary)]">
          {outstanding.length} open · $
          {totalOutstanding.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </p>
        <Link href="/invoices" className="text-xs text-[var(--brand-primary)] hover:underline">
          View all
        </Link>
      </div>

      <div className="space-y-3">
        {outstanding.map((inv) => {
          const isOverdue =
            inv.dueDate &&
            new Date(inv.dueDate) < new Date() &&
            (inv.status || 'draft') !== 'paid';
          return (
            <div
              key={inv.id}
              className="p-3 bg-[var(--bg-secondary)] rounded-lg border border-[var(--border-color)]"
            >
              <div className="flex justify-between items-start gap-2 mb-1">
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  {inv.to || 'Unknown client'}
                </span>
                <span className="font-bold text-sm whitespace-nowrap">
                  ${Number(inv.total || 0).toFixed(2)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span className="font-mono truncate max-w-[120px]">{inv.id}</span>
                {inv.dueDate && (
                  <span className={isOverdue ? 'text-red-400 font-medium' : ''}>
                    {isOverdue ? 'Overdue ' : 'Due '}
                    {new Date(inv.dueDate).toLocaleDateString('en-US', {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                )}
              </div>

              {Number(inv.xrpAmount) > 0 && (
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  ≈ {Number(inv.xrpAmount).toFixed(2)} XRP
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default function RightSidebar() {
  return (
    <div className="p-6 h-full overflow-y-auto text-[var(--text-primary)]">
      <XRPPriceCard />
      <ConvertCard />

      <h2 className="text-xl font-bold mb-4">Year overview</h2>
      <div className="bg-[var(--bg-secondary)] rounded-xl p-4 mb-6 border border-[var(--border-color)]">
        <p className="text-sm text-[var(--text-secondary)]">Settled unlocks CSV</p>
        <p className="text-sm text-[var(--text-muted)] mt-1">US · Europe · Japan · {PLATFORM_FEE_PERCENT_LABEL} when paid</p>
      </div>

      <h3 className="text-lg font-bold mb-4">Outstanding</h3>
      <OutstandingCard />

      <h3 className="text-lg font-bold mb-4">Quick Actions</h3>
      <CreateInvoiceButton variant="full" />
    </div>
  );
}
