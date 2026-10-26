'use client';

import { useState, useEffect, createContext, useContext } from 'react';
import Link from 'next/link';
import { Invoice } from '@/types';
import { api } from '@/lib/data-client';
import CreateInvoiceButton from '@/components/layout/CreateInvoiceButton';
import { useWallet } from '@/context/WalletContext';
import { isDemoWallet } from '@/lib/demo';

type Quote = { usd: number; change24h: number | null; eur: number | null; jpy: number | null } | null;
export type Quotes = { xrp: Quote; btc: Quote; stale?: boolean; asOf?: number } | null;

/** View-only /demo preview: fixed quotes and outstanding list; no fetches. */
export type DemoSidebarData = { quotes: Quotes; mstr: { price: number; changePct: number }; outstanding: Invoice[] };
const DemoSidebarContext = createContext<DemoSidebarData | null>(null);

/** One shared poll of our own /api/quotes/crypto (server-side CoinGecko, cached) for all cards. */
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
  const demo = useContext(DemoSidebarContext);
  const [q, setQ] = useState<Quotes>(demo?.quotes ?? null);
  const [loading, setLoading] = useState(!demo);
  useEffect(() => {
    if (demo) return;
    let live = true;
    const run = () => loadQuotes().then((v) => { if (live) { if (v) setQ(v); setLoading(false); } });
    run();
    const id = setInterval(run, 60000);
    return () => { live = false; clearInterval(id); };
  }, [demo]);
  return { q, loading };
}

const PriceCard = ({ coin, label }: { coin: 'xrp' | 'btc'; label: string }) => {
  const { q, loading } = useQuotes();
  const price = q?.[coin]?.usd ?? null;
  const change = q?.[coin]?.change24h ?? null;
  const coinId = coin === 'btc' ? 'bitcoin' : 'ripple';
  const delayed = !!q?.stale && price != null;

  if (loading) {
    return (
      <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
        <div className="text-sm text-[var(--text-secondary)]">{label} Price (Live)</div>
        <div className="text-[var(--text-secondary)] text-sm">Loading...</div>
      </div>
    );
  }

  const isUp = change !== null && change > 0;
  const arrow = isUp ? '↑' : '↓';
  const color = isUp ? 'text-green-500' : 'text-red-500';

  return (
    <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
      <div className="text-sm text-[var(--text-secondary)] mb-1">{label} Price (Live)</div>
      <div className="text-2xl font-bold text-[var(--text-primary)]">
        {price != null ? `$${price.toFixed(coinId === 'bitcoin' ? 0 : 4)}` : '$—.--'}
        {change !== null && (
          <span className={`ml-2 text-lg ${color}`}>
            {arrow} {Math.abs(change).toFixed(2)}%
          </span>
        )}
      </div>
      <div className="text-xs text-[var(--text-secondary)] mt-1">
        {delayed ? <span className="text-amber-500" title="Live price temporarily unavailable; showing the last price">Delayed · </span> : null}
        Powered by CoinGecko
      </div>
    </div>
  );
};

/** MicroStrategy / Strategy (NASDAQ: MSTR) — BTC proxy equity */
const MSTRPriceCard = () => {
  const demo = useContext(DemoSidebarContext);
  const [price, setPrice] = useState<number | null>(demo?.mstr.price ?? null);
  const [change, setChange] = useState<number | null>(demo?.mstr.changePct ?? null);
  const [loading, setLoading] = useState(!demo);

  useEffect(() => {
    if (demo) return;
    const fetchPrice = async () => {
      try {
        const res = await fetch('/api/quotes/mstr');
        if (res.ok) {
          const data = await res.json();
          setPrice(typeof data.price === 'number' ? data.price : null);
          setChange(typeof data.changePct === 'number' ? data.changePct : null);
        } else {
          setPrice(null);
          setChange(null);
        }
      } catch (err) {
        console.error('MSTR price fetch failed', err);
        setPrice(null);
        setChange(null);
      } finally {
        setLoading(false);
      }
    };

    fetchPrice();
    const interval = setInterval(fetchPrice, 60000);
    return () => clearInterval(interval);
  }, [demo]);

  if (loading) {
    return (
      <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
        <div className="text-sm text-[var(--text-secondary)]">MicroStrategy (MSTR)</div>
        <div className="text-[var(--text-secondary)] text-sm">Loading...</div>
      </div>
    );
  }

  const isUp = change !== null && change > 0;
  const arrow = isUp ? '↑' : '↓';
  const color = isUp ? 'text-green-500' : change !== null ? 'text-red-500' : 'text-[var(--text-muted)]';

  return (
    <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
      <div className="text-sm text-[var(--text-secondary)] mb-1">MicroStrategy (MSTR)</div>
      <div className="text-2xl font-bold text-[var(--text-primary)]">
        ${price != null ? price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—.--'}
        {change !== null && (
          <span className={`ml-2 text-lg ${color}`}>
            {arrow} {Math.abs(change).toFixed(2)}%
          </span>
        )}
      </div>
      <div className="text-xs text-[var(--text-secondary)] mt-1">NASDAQ · Strategy / BTC treasury</div>
    </div>
  );
};

const XRPPriceCard = () => <PriceCard coin="xrp" label="XRP" />;
const BTCPriceCard = () => <PriceCard coin="btc" label="BTC" />;

type Region = 'us' | 'europe' | 'japan';

/** Indicative convert: bill USD → settlement assets + regional fiat display */
const ConvertCard = () => {
  const [usd, setUsd] = useState('100');
  const [region, setRegion] = useState<Region>('us');

  const { q } = useQuotes();
  const xrpUsd = q?.xrp?.usd ?? null;
  const btcUsd = q?.btc?.usd ?? null;
  // USD per EUR / per JPY, derived from the XRP cross rates.
  const eurUsd = q?.xrp?.usd && q?.xrp?.eur ? q.xrp.usd / q.xrp.eur : null;
  const jpyUsd = q?.xrp?.usd && q?.xrp?.jpy ? q.xrp.usd / q.xrp.jpy : null;

  const amount = parseFloat(usd) || 0;
  const xrpOut = xrpUsd && xrpUsd > 0 ? amount / xrpUsd : null;
  const btcOut = btcUsd && btcUsd > 0 ? amount / btcUsd : null;
  const usdcOut = amount;
  const localFiat =
    region === 'europe' && eurUsd
      ? amount / eurUsd
      : region === 'japan' && jpyUsd
        ? amount / jpyUsd
        : amount;
  const localLabel = region === 'europe' ? 'EUR' : region === 'japan' ? 'JPY' : 'USD';

  return (
    <div className="mb-4 p-4 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-color)]">
      <div className="text-sm text-[var(--text-secondary)] mb-2">Convert (indicative)</div>
      <div className="flex gap-2 mb-3">
        <input
          type="number"
          min="0"
          step="0.01"
          value={usd}
          onChange={(e) => setUsd(e.target.value)}
          className="flex-1 bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm"
          placeholder="USD"
        />
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value as Region)}
          className="bg-[var(--bg-primary)] border border-[var(--border-color)] rounded-lg px-2 py-2 text-xs"
        >
          <option value="us">US</option>
          <option value="europe">EU</option>
          <option value="japan">JP</option>
        </select>
      </div>
      <div className="space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">≈ XRP</span>
          <span className="font-mono">{xrpOut != null ? xrpOut.toFixed(4) : '—'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">≈ USDC</span>
          <span className="font-mono">{usdcOut.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-muted)]">≈ BTC</span>
          <span className="font-mono">{btcOut != null ? btcOut.toFixed(6) : '—'}</span>
        </div>
        <div className="flex justify-between border-t border-[var(--border-color)] pt-1.5 mt-1">
          <span className="text-[var(--text-muted)]">Region ({localLabel})</span>
          <span className="font-mono">
            {region === 'us'
              ? `$${amount.toFixed(2)}`
              : localFiat.toLocaleString(undefined, { maximumFractionDigits: region === 'japan' ? 0 : 2 })}
          </span>
        </div>
      </div>
      <p className="text-[10px] text-[var(--text-muted)] mt-2 leading-relaxed">
        Live rates · not a guaranteed settle quote · you never custody funds
      </p>
    </div>
  );
};

const OutstandingCard = () => {
  const [outstanding, setOutstanding] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const { wallet, isConnected } = useWallet();
  const demo = isDemoWallet(wallet?.address);
  const demoData = useContext(DemoSidebarContext);

  const loadOutstanding = async () => {
    if (demoData) {
      setOutstanding(demoData.outstanding);
      setLoading(false);
      return;
    }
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
  }, [wallet?.address, isConnected, demo, demoData]);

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

export default function RightSidebar({ demo }: { demo?: DemoSidebarData } = {}) {
  return (
    <DemoSidebarContext.Provider value={demo ?? null}>
    <div className="p-6 h-full overflow-y-auto text-[var(--text-primary)]">
      <XRPPriceCard />
      <BTCPriceCard />
      <MSTRPriceCard />
      <ConvertCard />

      <h2 className="text-xl font-bold mb-4">Tax Overview</h2>
      <div className="bg-[var(--bg-secondary)] rounded-xl p-4 mb-6 border border-[var(--border-color)]">
        <p className="text-sm text-[var(--text-secondary)]">Settled unlocks CSV</p>
        <p className="text-sm text-[var(--text-muted)] mt-1">US · Europe · Japan · 1% when paid</p>
      </div>

      <h3 className="text-lg font-bold mb-4">Outstanding</h3>
      <OutstandingCard />

      <h3 className="text-lg font-bold mb-4">Quick Actions</h3>
      <CreateInvoiceButton variant="full" />
    </div>
    </DemoSidebarContext.Provider>
  );
}
