'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Invoice } from '@/types';
import { api } from '@/lib/data-client';
import CreateInvoiceButton from '@/components/layout/CreateInvoiceButton';
import { useWallet } from '@/context/WalletContext';
import { isDemoWallet } from '@/lib/demo';

type Quote = { usd: number; change24h: number | null; eur: number | null; jpy: number | null } | null;
type Quotes = { xrp: Quote; btc: Quote; stale?: boolean; asOf?: number } | null;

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
  const [q, setQ] = useState<Quotes>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const run = () => loadQuotes().then((v) => { if (live) { if (v) setQ(v); setLoading(false); } });
    run();
    const id = setInterval(run, 60000);
    return () => { live = false; clearInterval(id); };
  }, []);
  return { q, loading };
}

/** Sign (real minus), arrow and status colour, so colour is never the only signal. */
function Change({ value }: { value: number }) {
  const up = value > 0;
  const down = value < 0;
  const cls = up ? 'text-[var(--success)]' : down ? 'text-[var(--danger)]' : 'text-[var(--text-3)]';
  return (
    <span className={`ml-2 text-[13px] font-medium leading-5 tabular-nums ${cls}`}>
      {up ? '↑ +' : down ? '↓ −' : ''}
      {Math.abs(value).toFixed(2)}%
    </span>
  );
}

/** 240ms status-soft tint when a live price moves, then it fades. No number roll. */
function usePriceTint(price: number | null) {
  const prev = useRef<number | null>(null);
  const [tint, setTint] = useState<'' | 'up' | 'down'>('');
  useEffect(() => {
    const before = prev.current;
    prev.current = price;
    if (before == null || price == null || before === price) return;
    setTint(price > before ? 'up' : 'down');
    const id = setTimeout(() => setTint(''), 240);
    return () => clearTimeout(id);
  }, [price]);
  return tint ? `price-tint-${tint}` : '';
}

const PriceCard = ({ coin, label }: { coin: 'xrp' | 'btc'; label: string }) => {
  const { q, loading } = useQuotes();
  const price = q?.[coin]?.usd ?? null;
  const change = q?.[coin]?.change24h ?? null;
  const coinId = coin === 'btc' ? 'bitcoin' : 'ripple';
  const delayed = !!q?.stale && price != null;
  const tint = usePriceTint(price);

  if (loading) {
    return (
      <div className="mb-3 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 py-3.5">
        <div className="text-[13px] font-medium leading-5 text-[var(--text-2)]">{label} Price (Live)</div>
        <div className="text-[13px] leading-5 text-[var(--text-3)]">Loading...</div>
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 py-3.5">
      <div className="text-[13px] font-medium leading-5 text-[var(--text-2)]">{label} Price (Live)</div>
      <div className={`price-value rounded-[var(--r-sm)] text-[22px] font-semibold leading-7 tabular-nums text-[var(--text)] ${tint}`}>
        {price != null ? `$${price.toFixed(coinId === 'bitcoin' ? 0 : 4)}` : '$—.--'}
        {change !== null && <Change value={change} />}
      </div>
      <div className="text-xs leading-4 text-[var(--text-3)]">
        {delayed ? <span className="text-[var(--warning)]" title="Live price temporarily unavailable; showing the last price">Delayed · </span> : null}
        Powered by CoinGecko
      </div>
    </div>
  );
};

/** MicroStrategy / Strategy (NASDAQ: MSTR) — BTC proxy equity */
const MSTRPriceCard = () => {
  const [price, setPrice] = useState<number | null>(null);
  const [change, setChange] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const tint = usePriceTint(price);

  useEffect(() => {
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
  }, []);

  if (loading) {
    return (
      <div className="mb-3 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 py-3.5">
        <div className="text-[13px] font-medium leading-5 text-[var(--text-2)]">MicroStrategy (MSTR)</div>
        <div className="text-[13px] leading-5 text-[var(--text-3)]">Loading...</div>
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 py-3.5">
      <div className="text-[13px] font-medium leading-5 text-[var(--text-2)]">MicroStrategy (MSTR)</div>
      <div className={`price-value rounded-[var(--r-sm)] text-[22px] font-semibold leading-7 tabular-nums text-[var(--text)] ${tint}`}>
        ${price != null ? price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—.--'}
        {change !== null && <Change value={change} />}
      </div>
      <div className="text-xs leading-4 text-[var(--text-3)]">NASDAQ · Strategy / BTC treasury</div>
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
    <div className="mb-3 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] px-4 py-3.5">
      <div className="mb-2 text-[13px] font-medium leading-5 text-[var(--text-2)]">Convert (indicative)</div>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_72px] gap-2">
        <input
          type="number"
          min="0"
          step="0.01"
          value={usd}
          onChange={(e) => setUsd(e.target.value)}
          className="ui-field ui-field--sm tabular-nums"
          placeholder="USD"
          aria-label="Amount in USD"
        />
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value as Region)}
          className="ui-field ui-field--sm pl-2 pr-1"
          aria-label="Region"
        >
          <option value="us">US</option>
          <option value="europe">EU</option>
          <option value="japan">JP</option>
        </select>
      </div>
      <div className="space-y-1.5 text-[13px] leading-5 tabular-nums">
        <div className="flex justify-between">
          <span className="text-[var(--text-2)]">≈ XRP</span>
          <span className="text-right font-mono text-[var(--text)]">{xrpOut != null ? xrpOut.toFixed(4) : '—'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-2)]">≈ USDC</span>
          <span className="text-right font-mono text-[var(--text)]">{usdcOut.toFixed(2)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[var(--text-2)]">≈ BTC</span>
          <span className="text-right font-mono text-[var(--text)]">{btcOut != null ? btcOut.toFixed(6) : '—'}</span>
        </div>
        <div className="mt-1 flex justify-between border-t border-[var(--border)] pt-1.5">
          <span className="text-[var(--text-2)]">Region ({localLabel})</span>
          <span className="text-right font-mono text-[var(--text)]">
            {region === 'us'
              ? `$${amount.toFixed(2)}`
              : localFiat.toLocaleString(undefined, { maximumFractionDigits: region === 'japan' ? 0 : 2 })}
          </span>
        </div>
      </div>
      <p className="mt-2 text-xs leading-4 text-[var(--text-3)]">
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
        <p className="text-sm text-[var(--text-2)]">No outstanding invoices 🎉</p>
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
        <Link href="/invoices" className="ui-link text-xs">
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
              className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] p-3"
            >
              <div className="flex justify-between items-start gap-2 mb-1">
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  {inv.to || 'Unknown client'}
                </span>
                <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                  ${Number(inv.total || 0).toFixed(2)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span className="font-mono truncate max-w-[120px]">{inv.id}</span>
                {inv.dueDate && (
                  <span className={isOverdue ? 'font-medium text-[var(--danger)]' : ''}>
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
    <div className="h-full overflow-y-auto px-5 py-6 text-[var(--text)]">
      <XRPPriceCard />
      <BTCPriceCard />
      <MSTRPriceCard />
      <ConvertCard />

      <h2 className="ui-h3 mb-3 mt-6">Tax Overview</h2>
      <div className="mb-6 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg)] p-4">
        <p className="text-[13px] font-medium leading-5 text-[var(--text)]">Settled unlocks CSV</p>
        <p className="text-[13px] leading-5 text-[var(--text-3)]">US · Europe · Japan · 1% when paid</p>
      </div>

      <h3 className="ui-h3 mb-3">Outstanding</h3>
      <OutstandingCard />

      <h3 className="ui-h3 mb-3">Quick Actions</h3>
      <CreateInvoiceButton variant="full" />
    </div>
  );
}
