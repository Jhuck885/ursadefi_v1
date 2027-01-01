'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  formatCentralTime,
  formatCentralTimeShort,
} from '@/lib/sentiment/scoring';
import type {
  CompositeStatus,
  GoogleTrendsSnapshot,
  PillarKey,
  PillarReading,
  PillarStatus,
  SentimentApiResponse,
  SentimentRange,
  SentimentSeriesPoint,
  SentimentTickRow,
  XCheckStatus,
} from '@/lib/sentiment/types';
import { FIXED_WEIGHTS } from '@/lib/sentiment/types';
import {
  GOOGLE_TRENDS_KEYWORDS_V1,
  GOOGLE_TRENDS_VERSION,
  X_QUERIES_V1,
  X_QUERY_VERSION,
} from '@/lib/sentiment/x-queries.v1';

function toFiniteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Dollar strike label. Null, zero, and negative strikes stay unavailable — never a placeholder level. */
function formatStrikeUsd(strike: number | null): string | null {
  if (strike === null || !Number.isFinite(strike) || strike <= 0) return null;
  const fractionDigits = Number.isInteger(strike) ? 0 : 2;
  return `$${strike.toLocaleString('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}`;
}

const PILLAR_META: { key: PillarKey; shortLabel: string; title: string; weight: number }[] = [
  { key: 'x', shortLabel: 'X+GT', title: 'Social & search intent (X posts + Google Trends)', weight: FIXED_WEIGHTS.x },
  { key: 'etf', shortLabel: 'ETF', title: 'US spot ETF flows', weight: FIXED_WEIGHTS.etf },
  { key: 'deriv', shortLabel: 'Deriv', title: 'Derivatives positioning', weight: FIXED_WEIGHTS.deriv },
  { key: 'pm', shortLabel: 'PM', title: 'Prediction markets: Polymarket', weight: FIXED_WEIGHTS.pm },
];

function formatWeightsSummary(weights: Partial<Record<PillarKey, number>> | null | undefined): string {
  if (!weights) return 'none';
  const parts = PILLAR_META.flatMap((m) => {
    const val = weights[m.key];
    return typeof val === 'number' && Number.isFinite(val) ? [`${m.shortLabel} ${val.toFixed(1)}%`] : [];
  });
  return parts.length > 0 ? parts.join(' · ') : 'none';
}

const SOURCES_LIST = [
  { data: 'BTC price (display & BRTI proxy)', source: 'Coinbase Exchange BTC-USD', url: 'https://www.coinbase.com/', type: 'Primary exchange price standard' },
  { data: 'BTC price (Polymarket strike anchor)', source: 'Binance BTC/USDT (data-api.binance.vision)', url: 'https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT', type: 'Resolution exchange venue' },
  { data: 'US spot ETF flows', source: 'Farside Investors (farside.co.uk/btc)', url: 'https://farside.co.uk/btc/', type: 'Non-primary aggregator' },
  { data: 'Perpetual funding & dated futures', source: 'OKX, Deribit, Kraken Futures', url: 'https://www.deribit.com/', type: 'Derivatives exchanges' },
  { data: 'Risk-free rate (SOFR)', source: 'Federal Reserve Bank of New York', url: 'https://markets.newyorkfed.org/api/rates/secured/sofr/last/1.json', type: 'Primary, official' },
  { data: 'Prediction odds (scored 20%)', source: "Polymarket's international markets (Gamma API)", url: 'https://polymarket.com/', type: 'Crypto-settled prediction market' },
  { data: 'Downside cross-check (0% weight)', source: 'KalshiEX LLC (CFTC-designated, PR 8302-20)', url: 'https://kalshi.com/', type: 'CFTC-designated US exchange' },
  { data: 'X intent counts (15% sub-feed)', source: 'X API v2 recent counts (posts only)', url: 'https://x.com/', type: 'Social platform' },
  { data: 'Search intent (15% sub-feed)', source: 'Google Trends comparative timeseries', url: 'https://trends.google.com/', type: 'Search interest benchmark' },
  { data: 'Reference benchmark', source: 'Alternative.me Crypto Fear & Greed Index', url: 'https://alternative.me/crypto/fear-and-greed-index/', type: 'Non-primary, proprietary' },
];

function StatusBadge({ status }: { status: PillarStatus | CompositeStatus | XCheckStatus }) {
  const cls =
    status === 'live' || status === 'aligned'
      ? 'bg-[var(--success-bg)] text-[var(--success-fg)] border-[var(--success-border)]'
      : status === 'stale' || status === 'degraded' || status === 'divergent'
        ? 'bg-[var(--warning-bg)] text-[var(--warning-fg)] border-[var(--warning-border)]'
        : 'bg-[var(--danger-bg)] text-[var(--danger)] border-[var(--danger-border)]';
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {label}
    </span>
  );
}

function TrendChart({
  series,
  altmeDaily,
}: {
  series: SentimentSeriesPoint[];
  altmeDaily: { day_utc: string; altme_fng: number }[];
}) {
  const [showPillars, setShowPillars] = useState<Record<PillarKey, boolean>>({
    x: false,
    etf: false,
    deriv: false,
    pm: false,
  });
  const [btcMode, setBtcMode] = useState<'usd' | 'pct'>('usd');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 880;
  const height = 310;
  const pad = { l: 48, r: 68, t: 20, b: 36 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;

  const altMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of altmeDaily) m.set(r.day_utc, r.altme_fng);
    return m;
  }, [altmeDaily]);

  const enriched = useMemo(
    () =>
      series.map((pt) => ({
        ...pt,
        altRef: pt.altme_fng ?? altMap.get(pt.tick_utc.slice(0, 10)) ?? null,
      })),
    [series, altMap],
  );

  const firstBtc = enriched.find((p) => p.btc_coinbase && p.btc_coinbase > 0)?.btc_coinbase ?? null;
  const maxBtc = Math.max(1000, ...enriched.map((p) => p.btc_coinbase ?? 0)) * 1.1;

  const pctVals = enriched
    .map((p) => (firstBtc && p.btc_coinbase ? ((p.btc_coinbase - firstBtc) / firstBtc) * 100 : null))
    .filter((v): v is number => v !== null);
  const pctMin = pctVals.length ? Math.min(-5, Math.floor(Math.min(...pctVals) - 1)) : -5;
  const pctMax = pctVals.length ? Math.max(5, Math.ceil(Math.max(...pctVals) + 1)) : 5;

  const xPos = (i: number) =>
    pad.l + (enriched.length <= 1 ? innerW / 2 : (i / (enriched.length - 1)) * innerW);
  const yScore = (v: number) => pad.t + innerH - (Math.max(0, Math.min(100, v)) / 100) * innerH;
  const yBtc = (usd: number) => {
    if (btcMode === 'usd') {
      // S5: BTC axis starts at $0
      return pad.t + innerH - (Math.max(0, usd) / maxBtc) * innerH;
    }
    const pct = firstBtc ? ((usd - firstBtc) / firstBtc) * 100 : 0;
    const span = pctMax - pctMin || 1;
    return pad.t + innerH - ((pct - pctMin) / span) * innerH;
  };

  /** Split polyline segments strictly across null/unavailable points — never interpolate gaps. */
  const buildSegments = (getter: (pt: (typeof enriched)[number]) => number | null, yFn: (v: number) => number) => {
    const segs: string[] = [];
    let current: string[] = [];
    enriched.forEach((pt, i) => {
      const val = getter(pt);
      if (val === null || !Number.isFinite(val)) {
        if (current.length > 0) {
          segs.push(current.join(' '));
          current = [];
        }
      } else {
        current.push(`${xPos(i).toFixed(1)},${yFn(val).toFixed(1)}`);
      }
    });
    if (current.length > 0) segs.push(current.join(' '));
    return segs;
  };

  const compositeSegs = buildSegments(
    (p) => (p.composite_status === 'unavailable' ? null : p.composite),
    yScore,
  );
  const altSegs = buildSegments((p) => p.altRef, yScore);
  const btcSegs = buildSegments((p) => p.btc_coinbase, yBtc);

  const pillarColors: Record<PillarKey, string> = {
    x: 'var(--brand-accent)',
    etf: 'var(--success-fg)',
    deriv: 'var(--text-secondary)',
    pm: 'var(--sent-fg)',
  };

  const activePoint = hoverIdx !== null ? enriched[hoverIdx] : enriched[enriched.length - 1] ?? null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[var(--text-muted)] font-medium">Overlay pillars:</span>
          {PILLAR_META.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setShowPillars((prev) => ({ ...prev, [p.key]: !prev[p.key] }))}
              className={`px-2.5 py-1 rounded-full border transition ${
                showPillars[p.key]
                  ? 'border-[var(--brand-primary)] bg-[var(--sent-bg)] text-[var(--sent-fg)] font-semibold'
                  : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
              }`}
            >
              {p.shortLabel} ({p.weight}%)
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-full border border-[var(--border-color)] p-0.5">
          <button
            type="button"
            onClick={() => setBtcMode('usd')}
            className={`px-2.5 py-1 rounded-full text-xs ${
              btcMode === 'usd'
                ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)]'
            }`}
          >
            BTC ($ from $0)
          </button>
          <button
            type="button"
            onClick={() => setBtcMode('pct')}
            className={`px-2.5 py-1 rounded-full text-xs ${
              btcMode === 'pct'
                ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)]'
            }`}
          >
            BTC (% chg)
          </button>
        </div>
      </div>

      {enriched.length === 0 ? (
        <div className="h-56 flex items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] text-sm text-[var(--text-muted)]">
          No sentiment ticks recorded in this window yet.
        </div>
      ) : (
        <div className="relative overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto min-w-[540px]"
            role="img"
            aria-label="UrsaDeFi Real-Time Bitcoin Sentiment Index running trend chart"
          >
            <title>UrsaDeFi Bitcoin Sentiment Index vs Alternative.me and BTC Price</title>
            {[0, 25, 50, 75, 100].map((tick) => (
              <g key={tick}>
                <line
                  x1={pad.l}
                  x2={pad.l + innerW}
                  y1={yScore(tick)}
                  y2={yScore(tick)}
                  stroke="var(--border-color)"
                  strokeDasharray={tick === 50 ? '4 4' : undefined}
                  strokeWidth={1}
                />
                <text
                  x={pad.l - 8}
                  y={yScore(tick) + 4}
                  textAnchor="end"
                  fill="var(--text-muted)"
                  fontSize="11"
                >
                  {tick}
                </text>
              </g>
            ))}

            {/* Right BTC axis labels */}
            {[0, 0.5, 1].map((frac) => {
              const y = pad.t + innerH - frac * innerH;
              const label =
                btcMode === 'usd'
                  ? `$${Math.round((maxBtc * frac) / 1000)}k`
                  : `${(pctMin + (pctMax - pctMin) * frac).toFixed(1)}%`;
              return (
                <text
                  key={frac}
                  x={pad.l + innerW + 8}
                  y={y + 4}
                  textAnchor="start"
                  fill="var(--text-muted)"
                  fontSize="11"
                >
                  {label}
                </text>
              );
            })}

            {/* Mark unavailable intervals explicitly with subtle danger hatch band */}
            {enriched.map((pt, i) => {
              if (pt.composite_status !== 'unavailable') return null;
              const x = xPos(i);
              const w = Math.max(4, innerW / Math.max(enriched.length, 1));
              return (
                <rect
                  key={`gap-${pt.tick_utc}`}
                  x={x - w / 2}
                  y={pad.t}
                  width={w}
                  height={innerH}
                  fill="var(--danger-bg)"
                  opacity={0.45}
                />
              );
            })}

            {/* Optional pillar overlays */}
            {PILLAR_META.map((p) => {
              if (!showPillars[p.key]) return null;
              const segs = buildSegments((pt) => pt[p.key], yScore);
              return segs.map((pts, idx) => (
                <polyline
                  key={`${p.key}-${idx}`}
                  fill="none"
                  stroke={pillarColors[p.key]}
                  strokeWidth={1.6}
                  strokeOpacity={0.8}
                  points={pts}
                />
              ));
            })}

            {/* BTC spot secondary line */}
            {btcSegs.map((pts, idx) => (
              <polyline
                key={`btc-${idx}`}
                fill="none"
                stroke="var(--text-muted)"
                strokeWidth={1.5}
                strokeOpacity={0.55}
                points={pts}
              />
            ))}

            {/* Alternative.me dashed reference line */}
            {altSegs.map((pts, idx) => (
              <polyline
                key={`alt-${idx}`}
                fill="none"
                stroke="var(--danger)"
                strokeWidth={1.8}
                strokeDasharray="5 4"
                points={pts}
              />
            ))}

            {/* Primary UrsaDeFi composite line (breaks on gaps, never interpolated) */}
            {compositeSegs.map((pts, idx) => (
              <polyline
                key={`comp-${idx}`}
                fill="none"
                stroke="var(--brand-primary)"
                strokeWidth={2.75}
                points={pts}
              />
            ))}

            {enriched.map((pt, i) => {
              const score = pt.composite_status === 'unavailable' ? null : pt.composite;
              const x = xPos(i);
              return (
                <g key={pt.tick_utc}>
                  {score !== null && (
                    <circle
                      cx={x}
                      cy={yScore(score)}
                      r={hoverIdx === i || enriched.length <= 3 ? 4.5 : 2.5}
                      fill="var(--brand-primary)"
                    />
                  )}
                  <rect
                    x={x - Math.max(6, innerW / Math.max(enriched.length * 2, 1))}
                    y={pad.t}
                    width={Math.max(12, innerW / Math.max(enriched.length, 1))}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoverIdx(i)}
                    onFocus={() => setHoverIdx(i)}
                  />
                </g>
              );
            })}

            {/* Bottom X labels (first, middle, last in CT) */}
            {Array.from(new Set([0, Math.floor(enriched.length / 2), enriched.length - 1]))
              .filter((i) => i >= 0 && i < enriched.length)
              .map((i) => (
                <text
                  key={`xl-${i}`}
                  x={xPos(i)}
                  y={height - 10}
                  textAnchor="middle"
                  fill="var(--text-muted)"
                  fontSize="10.5"
                >
                  {formatCentralTimeShort(enriched[i].tick_utc)}
                </text>
              ))}
          </svg>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] pt-1 border-t border-[var(--border-color)]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[var(--brand-primary)] inline-block" /> UrsaDeFi composite
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-[var(--danger)] inline-block" /> Alternative.me F&amp;G (ref)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[var(--text-muted)] opacity-60 inline-block" /> Coinbase BTC-USD
          </span>
        </div>
        {activePoint && (
          <div className="font-mono text-[11px] text-[var(--text-secondary)]">
            {formatCentralTimeShort(activePoint.tick_utc)} · Composite:{' '}
            {activePoint.composite !== null ? activePoint.composite.toFixed(1) : 'Unavailable'} · BTC:{' '}
            {activePoint.btc_coinbase
              ? `$${activePoint.btc_coinbase.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
              : '—'}
          </div>
        )}
      </div>
    </div>
  );
}

function KalshiCrossCheckChart({
  latest,
  series,
  xcheckStatus,
}: {
  latest: SentimentTickRow | null;
  series: SentimentSeriesPoint[];
  xcheckStatus: XCheckStatus;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const xcheck = latest?.kalshi_xcheck ?? null;
  const strikeRaw = toFiniteNum(latest?.kalshi_xcheck_strike ?? xcheck?.strike);
  const strike = strikeRaw !== null && strikeRaw > 0 ? strikeRaw : null;
  const strikeLabel = formatStrikeUsd(strike);
  const spot = toFiniteNum(latest?.xcheck_coinbase_spot ?? xcheck?.coinbase_spot ?? latest?.btc_coinbase);
  const kalshiMid = toFiniteNum(latest?.kalshi_xcheck_mid ?? xcheck?.kalshi_mid);
  const kalshiBid = toFiniteNum(xcheck?.kalshi_bid);
  const kalshiAsk = toFiniteNum(xcheck?.kalshi_ask);
  const pmMid = toFiniteNum(latest?.pm_xcheck_mid ?? xcheck?.pm_mid);
  const pmBid = toFiniteNum(xcheck?.pm_bid);
  const pmAsk = toFiniteNum(xcheck?.pm_ask);
  const divergencePp = toFiniteNum(latest?.divergence_pp ?? xcheck?.divergence_pp);
  const openInterest = toFiniteNum(xcheck?.kalshi_open_interest);

  const dropToStrikePct =
    spot && strike && spot > 0 ? ((strike - spot) / spot) * 100 : null;

  const maxQuotePct = Math.max(
    0,
    ...[kalshiMid, kalshiAsk, pmMid, pmAsk]
      .filter((v): v is number => v !== null)
      .map((v) => v * 100),
  );
  const axisMaxPct = maxQuotePct <= 45 ? 50 : maxQuotePct <= 72 ? 80 : 100;
  const gridTicks =
    axisMaxPct === 50
      ? [0, 10, 20, 30, 40, 50]
      : axisMaxPct === 80
        ? [0, 20, 40, 60, 80]
        : [0, 25, 50, 75, 100];

  const toTrackPct = (prob01: number) =>
    Math.max(0, Math.min(100, ((prob01 * 100) / axisMaxPct) * 100));

  const formatProbPct = (prob01: number | null) =>
    prob01 !== null ? `${(prob01 * 100).toFixed(1)}%` : '—';

  const formatSpread = (bid: number | null, ask: number | null) =>
    bid !== null && ask !== null
      ? `Bid ${(bid * 100).toFixed(1)}% · Ask ${(ask * 100).toFixed(1)}%`
      : 'No quote';

  const venues = [
    {
      id: 'kalshi',
      name: 'Kalshi (US CFTC)',
      contract: strikeLabel ? `Below ${strikeLabel}` : 'Strike unavailable',
      mid: kalshiMid,
      bid: kalshiBid,
      ask: kalshiAsk,
      color: 'var(--brand-primary)',
    },
    {
      id: 'polymarket',
      name: 'Polymarket (Intl)',
      contract: strikeLabel ? `Dip to ${strikeLabel}` : 'Strike unavailable',
      mid: pmMid,
      bid: pmBid,
      ask: pmAsk,
      color: '#0EA5E9',
    },
  ];

  // Historical cross-check line chart when >= 2 logged ticks carry cross-check quotes
  const historyPts = useMemo(
    () =>
      series
        .map((pt) => {
          const k = toFiniteNum(pt.kalshi_mid);
          const p = toFiniteNum(pt.pm_mid);
          const d = toFiniteNum(pt.divergence_pp);
          return {
            tick_utc: pt.tick_utc,
            kalshiPct: k !== null ? k * 100 : null,
            pmPct: p !== null ? p * 100 : null,
            divergencePp: d,
          };
        })
        .filter((pt) => pt.kalshiPct !== null || pt.pmPct !== null),
    [series],
  );

  const histWidth = 760;
  const histHeight = 180;
  const histPad = { l: 44, r: 20, t: 16, b: 28 };
  const histInnerW = histWidth - histPad.l - histPad.r;
  const histInnerH = histHeight - histPad.t - histPad.b;

  const histMaxPct = useMemo(() => {
    const m = Math.max(
      axisMaxPct,
      ...historyPts.flatMap((pt) => [pt.kalshiPct ?? 0, pt.pmPct ?? 0]),
    );
    return m <= 50 ? 50 : m <= 80 ? 80 : 100;
  }, [axisMaxPct, historyPts]);

  const xHist = (i: number) =>
    histPad.l + (historyPts.length <= 1 ? histInnerW / 2 : (i / (historyPts.length - 1)) * histInnerW);
  const yHist = (pct: number) =>
    histPad.t + histInnerH - (Math.max(0, Math.min(histMaxPct, pct)) / histMaxPct) * histInnerH;

  const buildHistSegs = (getter: (pt: (typeof historyPts)[number]) => number | null) => {
    const segs: string[] = [];
    let current: string[] = [];
    historyPts.forEach((pt, i) => {
      const val = getter(pt);
      if (val === null || !Number.isFinite(val)) {
        if (current.length > 0) {
          segs.push(current.join(' '));
          current = [];
        }
      } else {
        current.push(`${xHist(i).toFixed(1)},${yHist(val).toFixed(1)}`);
      }
    });
    if (current.length > 0) segs.push(current.join(' '));
    return segs;
  };

  const kHistSegs = buildHistSegs((pt) => pt.kalshiPct);
  const pHistSegs = buildHistSegs((pt) => pt.pmPct);
  const activeHistPt = hoverIdx !== null ? historyPts[hoverIdx] : historyPts[historyPts.length - 1] ?? null;

  const divClamped = divergencePp !== null ? Math.max(-10, Math.min(10, divergencePp)) : 0;
  const divPinPct = 50 + (divClamped / 10) * 50;
  const divIsAligned = divergencePp !== null && Math.abs(divergencePp) <= 5;
  const divBarLeftPct = divClamped >= 0 ? 50 : divPinPct;
  const divBarWidthPct = Math.abs(divPinPct - 50);

  return (
    <section className="card rounded-2xl p-5 border-l-4 border-l-[var(--brand-primary)] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
            Cross-check · not scored · 0%
          </span>
          <h2 className="text-sm sm:text-base font-semibold">
            Kalshi (CFTC-regulated) vs Polymarket International Downside Check
          </h2>
        </div>
        <StatusBadge status={xcheckStatus} />
      </div>

      <p
        className="text-[11px] leading-relaxed text-[var(--text-muted)]"
        title="Downside strike rule: liquid Kalshi below-contract matched to an open Polymarket dip, 10-25% log-below Coinbase spot and closest to 15% below. If that band is empty, the nearest qualifying strike under spot is used."
      >
        Strike is chosen live: a liquid Kalshi below-contract (spread at most 5 cents, open interest above zero, unexpired)
        matched to an open Polymarket downside market at the same strike. It must sit 10-25% log-below Coinbase spot, and
        the one closest to 15% below wins. If none qualifies in that band, the nearest qualifying strike under spot is used.
        No fixed dollar strike or expiry.
      </p>

      {/* Prompting question + Strike / Spot Context */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs sm:text-sm">
        <p className="font-medium text-[var(--text-primary)]">
          {strikeLabel ? (
            <>
              Implied probability of BTC dipping below <span className="font-mono font-semibold">{strikeLabel}</span>
            </>
          ) : (
            'Downside strike unavailable'
          )}
        </p>
        {spot !== null && (
          <p className="text-xs text-[var(--text-muted)] font-mono">
            Spot ${spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            {strikeLabel && dropToStrikePct !== null
              ? ` · ${strikeLabel} strike (${dropToStrikePct >= 0 ? '+' : ''}${dropToStrikePct.toFixed(1)}% vs spot)`
              : ''}
          </p>
        )}
      </div>

      {kalshiMid === null && pmMid === null ? (
        <div className="rounded-xl border border-dashed border-[var(--border-color)] p-4 text-xs text-[var(--text-muted)]">
          {xcheck?.note || 'No qualifying liquid Kalshi downside contract currently matched to Polymarket.'}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Part 1: Implied Probability & Bid-Ask Range Chart */}
          <div className="space-y-3">
            {venues.map((v) => {
              const midPct = v.mid !== null ? toTrackPct(v.mid) : null;
              const bidPct = v.bid !== null ? toTrackPct(v.bid) : null;
              const askPct = v.ask !== null ? toTrackPct(v.ask) : null;
              return (
                <div
                  key={v.id}
                  className="grid grid-cols-1 sm:grid-cols-[175px_1fr_145px] gap-2 sm:gap-4 items-center"
                >
                  <div className="flex sm:flex-col items-baseline sm:items-start justify-between gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                        style={{ backgroundColor: v.color }}
                      />
                      {v.name}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] sm:pl-[18px]">{v.contract}</span>
                  </div>

                  {/* Bar + Bid/Ask Whisker Track */}
                  <div className="relative h-8 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-color)]">
                    {/* Vertical scale gridlines */}
                    {gridTicks.slice(1, -1).map((tick) => (
                      <div
                        key={tick}
                        className="absolute inset-y-0 w-px border-l border-dashed border-[var(--border-color)]"
                        style={{ left: `${(tick / axisMaxPct) * 100}%` }}
                      />
                    ))}

                    {/* Midpoint probability fill bar */}
                    {midPct !== null && (
                      <div className="absolute inset-0 overflow-hidden rounded-lg">
                        <div
                          className="absolute inset-y-0 left-0 rounded-l-lg transition-all"
                          style={{ width: `${midPct}%`, backgroundColor: v.color, opacity: 0.22 }}
                        />
                      </div>
                    )}

                    {/* Bid-Ask spread band */}
                    {bidPct !== null && askPct !== null && (
                      <div
                        className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-sm"
                        style={{
                          left: `${Math.min(bidPct, askPct)}%`,
                          width: `${Math.max(0.75, Math.abs(askPct - bidPct))}%`,
                          backgroundColor: v.color,
                          opacity: 0.55,
                        }}
                      />
                    )}

                    {/* Midpoint marker dot */}
                    {midPct !== null && (
                      <div
                        className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--card-bg)] shadow-sm"
                        style={{ left: `${midPct}%`, backgroundColor: v.color }}
                      />
                    )}
                  </div>

                  {/* Right Numeric Readout */}
                  <div className="flex sm:flex-col items-baseline sm:items-end justify-between">
                    <span className="text-base sm:text-lg font-bold font-mono text-[var(--text-primary)]">
                      {formatProbPct(v.mid)}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      {formatSpread(v.bid, v.ask)}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Probability Axis Ticks */}
            <div className="grid grid-cols-1 sm:grid-cols-[175px_1fr_145px] gap-2 sm:gap-4 items-center">
              <div className="hidden sm:block text-[11px] text-[var(--text-muted)]">Implied odds scale</div>
              <div className="relative h-4 text-[11px] font-mono text-[var(--text-muted)]">
                {gridTicks.map((tick, idx) => {
                  const pct = (tick / axisMaxPct) * 100;
                  const alignCls =
                    idx === 0
                      ? 'left-0'
                      : idx === gridTicks.length - 1
                        ? 'right-0'
                        : '-translate-x-1/2';
                  return (
                    <span
                      key={tick}
                      className={`absolute top-0 ${alignCls}`}
                      style={idx === gridTicks.length - 1 ? undefined : { left: `${pct}%` }}
                    >
                      {tick}%
                    </span>
                  );
                })}
              </div>
              <div className="hidden sm:block" />
            </div>
          </div>

          {/* Part 2: Divergence / Alignment Meter (-10 pp to +10 pp) */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-secondary)]">
                Venue Divergence (Kalshi − Polymarket)
              </span>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {divergencePp !== null
                  ? `${divergencePp >= 0 ? '+' : ''}${divergencePp.toFixed(1)} pp · ${
                      divIsAligned ? 'Aligned within ±5.0 pp' : 'Divergent (> ±5.0 pp)'
                    }`
                  : '—'}
              </span>
            </div>

            <div className="relative h-6 rounded-md bg-[var(--bg-tertiary)] border border-[var(--border-color)] overflow-hidden">
              {/* Green ±5 pp aligned zone */}
              <div
                className="absolute inset-y-0 border-x border-dashed border-[var(--success-border)] bg-[var(--success-bg)]"
                style={{ left: '25%', width: '50%' }}
              />
              {/* Center 0 pp parity tick */}
              <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--text-muted)] opacity-60" />

              {divergencePp !== null && (
                <>
                  <div
                    className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full"
                    style={{
                      left: `${divBarLeftPct}%`,
                      width: `${Math.max(0.75, divBarWidthPct)}%`,
                      backgroundColor: divIsAligned ? 'var(--success-fg)' : 'var(--danger)',
                      opacity: 0.55,
                    }}
                  />
                  <div
                    className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--card-bg)] shadow-sm"
                    style={{
                      left: `${divPinPct}%`,
                      backgroundColor: divIsAligned ? 'var(--success-fg)' : 'var(--danger)',
                    }}
                  />
                </>
              )}
            </div>

            <div className="relative h-4 text-[10.5px] font-mono text-[var(--text-muted)]">
              <span className="absolute left-0">-10 pp (PM higher)</span>
              <span className="hidden sm:inline absolute left-[25%] -translate-x-1/2">-5 pp</span>
              <span className="absolute left-1/2 -translate-x-1/2">0 pp</span>
              <span className="hidden sm:inline absolute left-[75%] -translate-x-1/2">+5 pp</span>
              <span className="absolute right-0">+10 pp (Kalshi higher)</span>
            </div>
          </div>

          {/* Part 3: Cross-Check Historical Trend (when >= 2 ticks exist in selected range) */}
          {historyPts.length >= 2 ? (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Downside Odds History (Kalshi vs Polymarket)
                </span>
                {activeHistPt && (
                  <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                    {formatCentralTimeShort(activeHistPt.tick_utc)} · Kalshi{' '}
                    {activeHistPt.kalshiPct !== null ? `${activeHistPt.kalshiPct.toFixed(1)}%` : '—'} · PM{' '}
                    {activeHistPt.pmPct !== null ? `${activeHistPt.pmPct.toFixed(1)}%` : '—'}
                    {activeHistPt.divergencePp !== null
                      ? ` (${activeHistPt.divergencePp >= 0 ? '+' : ''}${activeHistPt.divergencePp.toFixed(1)} pp)`
                      : ''}
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <svg
                  viewBox={`0 0 ${histWidth} ${histHeight}`}
                  className="w-full h-auto min-w-[460px]"
                  role="img"
                  aria-label="Kalshi vs Polymarket downside probability history"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const tick = Math.round(histMaxPct * frac);
                    const y = yHist(tick);
                    return (
                      <g key={tick}>
                        <line
                          x1={histPad.l}
                          x2={histPad.l + histInnerW}
                          y1={y}
                          y2={y}
                          stroke="var(--border-color)"
                          strokeWidth={1}
                        />
                        <text
                          x={histPad.l - 8}
                          y={y + 4}
                          textAnchor="end"
                          fill="var(--text-muted)"
                          fontSize="10.5"
                        >
                          {tick}%
                        </text>
                      </g>
                    );
                  })}

                  {pHistSegs.map((pts, idx) => (
                    <polyline
                      key={`pm-hist-${idx}`}
                      fill="none"
                      stroke="#0EA5E9"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      points={pts}
                    />
                  ))}

                  {kHistSegs.map((pts, idx) => (
                    <polyline
                      key={`kalshi-hist-${idx}`}
                      fill="none"
                      stroke="var(--brand-primary)"
                      strokeWidth={2.5}
                      points={pts}
                    />
                  ))}

                  {historyPts.map((pt, i) => {
                    const x = xHist(i);
                    return (
                      <g key={pt.tick_utc}>
                        {pt.kalshiPct !== null && (
                          <circle
                            cx={x}
                            cy={yHist(pt.kalshiPct)}
                            r={hoverIdx === i ? 4.5 : 2.5}
                            fill="var(--brand-primary)"
                          />
                        )}
                        {pt.pmPct !== null && (
                          <circle
                            cx={x}
                            cy={yHist(pt.pmPct)}
                            r={hoverIdx === i ? 4.5 : 2.5}
                            fill="#0EA5E9"
                          />
                        )}
                        <rect
                          x={x - Math.max(6, histInnerW / Math.max(historyPts.length * 2, 1))}
                          y={histPad.t}
                          width={Math.max(12, histInnerW / Math.max(historyPts.length, 1))}
                          height={histInnerH}
                          fill="transparent"
                          onMouseEnter={() => setHoverIdx(i)}
                          onFocus={() => setHoverIdx(i)}
                        />
                      </g>
                    );
                  })}

                  {Array.from(new Set([0, Math.floor(historyPts.length / 2), historyPts.length - 1]))
                    .filter((i) => i >= 0 && i < historyPts.length)
                    .map((i) => (
                      <text
                        key={`hxl-${i}`}
                        x={xHist(i)}
                        y={histHeight - 6}
                        textAnchor="middle"
                        fill="var(--text-muted)"
                        fontSize="10.5"
                      >
                        {formatCentralTimeShort(historyPts[i].tick_utc)}
                      </text>
                    ))}
                </svg>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[var(--brand-primary)] inline-block" /> Kalshi (CFTC US)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-[#0EA5E9] inline-block" /> Polymarket (Intl)
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">
              Downside odds history line chart appears once 2+ ticks are logged in this time range.
            </p>
          )}
        </div>
      )}

      {/* Compact Diagnostic Metadata Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[var(--text-muted)] pt-3 border-t border-[var(--border-color)]">
        <div>
          Kalshi Ticker:{' '}
          <span className="font-mono text-[var(--text-secondary)]">{latest?.kalshi_xcheck_ticker ?? '—'}</span>
          {openInterest !== null && (
            <>
              <br />
              Kalshi OI:{' '}
              <span className="font-mono text-[var(--text-secondary)]">
                {Math.round(openInterest).toLocaleString('en-US')} contracts
              </span>
            </>
          )}
        </div>
        <div>
          Polymarket Contract:{' '}
          <span className="text-[var(--text-secondary)]">
            {xcheck?.pm_question ?? (strikeLabel ? `Will Bitcoin dip to ${strikeLabel}?` : 'Polymarket downside contract unavailable')}
          </span>
          <br />
          Data as of:{' '}
          <span className="font-mono">{formatCentralTime(xcheck?.kalshi_fetched_utc ?? latest?.computed_utc)}</span>
        </div>
        <div>
          Coinbase BTC-USD (BRTI proxy):{' '}
          <span className="font-mono text-[var(--text-secondary)]">
            {spot !== null
              ? `$${spot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : '—'}
          </span>
          <br />
          Isolation: 0% composite weight; failure never degrades Pillar 4.
        </div>
      </div>
    </section>
  );
}

export default function SentimentDashboard({
  initialData,
}: {
  initialData: SentimentApiResponse;
}) {
  const [data, setData] = useState<SentimentApiResponse>(initialData);
  const [loadingRange, setLoadingRange] = useState<SentimentRange | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [briefState, setBriefState] = useState<{
    loading: boolean;
    error: string | null;
    data: {
      configured: boolean;
      model: string;
      cached: boolean;
      brief: { headline: string; summary: string; drivers: string[]; watch_item: string } | null;
    } | null;
  }>({ loading: false, error: null, data: null });

  const loadGeminiBrief = async () => {
    setBriefState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await fetch('/api/btc-sentiment/brief');
      const json = (await res.json()) as {
        configured: boolean;
        model: string;
        cached: boolean;
        brief: { headline: string; summary: string; drivers: string[]; watch_item: string } | null;
        error?: string;
      };
      if (!res.ok) {
        setBriefState({ loading: false, error: json.error || 'Could not load brief.', data: null });
        return;
      }
      setBriefState({ loading: false, error: json.error ?? null, data: json });
    } catch {
      setBriefState({ loading: false, error: 'Failed to reach brief endpoint.', data: null });
    }
  };

  const latest = data.latest;
  const pillars: Record<PillarKey, PillarReading> | null = latest
    ? {
        x: latest.x_pillar,
        etf: latest.etf_pillar,
        deriv: latest.deriv_pillar,
        pm: latest.pm_pillar,
      }
    : null;

  const missingPillars = pillars
    ? PILLAR_META.filter((m) => pillars[m.key]?.status !== 'live').map((m) => m.title)
    : [];

  const anyStaleOrDropped = pillars
    ? Object.values(pillars).some((p) => p?.status === 'stale' || p?.status === 'dropped')
    : false;

  const showDegradedBanner =
    !latest || latest.composite_status !== 'live' || anyStaleOrDropped;

  const handleRangeChange = async (range: SentimentRange) => {
    setLoadingRange(range);
    try {
      const res = await fetch(`/api/btc-sentiment?range=${range}`);
      if (res.ok) {
        const json = (await res.json()) as SentimentApiResponse;
        setData(json);
      }
    } finally {
      setLoadingRange(null);
    }
  };

  const xcheckStatus: XCheckStatus = (
    latest?.xcheck_status ?? latest?.kalshi_xcheck?.status ?? 'unavailable'
  ) as XCheckStatus;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-10 space-y-6 text-[var(--text-primary)]">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[var(--border-color)]">
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ursa-logo.png"
            alt="UrsaDeFi"
            width={40}
            height={40}
            className="w-10 h-10 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] shrink-0"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                UrsaDeFi Real-Time Bitcoin Sentiment Index
              </h1>
              <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                Experimental
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
              Fear &amp; Greed Index replacement · 4 fixed-weight pillars ({data.meta.method_version}) ·{' '}
              <Link href="/whitepaper/btc-sentiment-index" className="text-[var(--brand-primary)] underline">
                Read rev4 White Paper →
              </Link>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-1 text-xs">
          <div className="font-mono text-sm font-semibold text-[var(--text-primary)]">
            BTC-USD (Coinbase):{' '}
            {latest?.btc_coinbase != null
              ? `$${Number(latest.btc_coinbase).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : '—'}
          </div>
          <div className="text-[var(--text-muted)]">
            Last updated: <span className="text-[var(--text-secondary)]">{formatCentralTime(data.meta.last_updated_utc)}</span>
          </div>
        </div>
      </header>

      {/* Degraded-mode banner */}
      {showDegradedBanner && (
        <div
          role="status"
          className="rounded-xl border border-[var(--border-color)] border-l-4 border-l-[var(--warning-fg)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] px-4 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2"
        >
          <div>
            <strong className="text-[var(--warning-fg)]">
              {!latest
                ? 'Awaiting initial snapshot: '
                : latest.composite_status === 'unavailable'
                  ? 'Composite unavailable (<3 live pillars): '
                  : 'Degraded reading (3/4 live pillars): '}
            </strong>
            {!latest
              ? 'Run migration 0014_btc_sentiment.sql and trigger /api/cron/btc-sentiment to populate live ticks.'
              : missingPillars.length > 0
                ? `Missing ${missingPillars.join(', ')}. Active weights: ${formatWeightsSummary(latest.weights_used)}.`
                : 'One or more pillars are using cached/stale inputs.'}
          </div>
        </div>
      )}

      {/* Top Grid: Composite Card + Alternative.me Benchmark Comparison */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider font-semibold text-[var(--text-muted)]">
                UrsaDeFi Composite Index (0–100)
              </p>
              {latest && latest.composite !== null && latest.composite_status !== 'unavailable' ? (
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-5xl font-bold tracking-tight text-[var(--brand-primary)] font-mono">
                    {Number(latest.composite).toFixed(1)}
                  </span>
                  <StatusBadge status={latest.composite_status} />
                </div>
              ) : (
                <div className="mt-2 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-bold text-[var(--danger)]">Composite unavailable</span>
                    <StatusBadge status="unavailable" />
                  </div>
                  {data.lastGoodComposite && (
                    <p className="text-xs text-[var(--text-muted)] font-mono">
                      Last good value: {Number(data.lastGoodComposite.score).toFixed(1)} at{' '}
                      {formatCentralTime(data.lastGoodComposite.tick_utc)}
                    </p>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="px-3 py-1.5 rounded-full border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition"
            >
              {drawerOpen ? 'Hide Methodology' : 'Methodology & Audit'}
            </button>
          </div>

          {/* S6: Explicit 30-day gating notice before word labels */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-color)] text-xs text-[var(--text-muted)]">
            <span>
              Word labels (&ldquo;Fear / Greed&rdquo;) suppressed until 30+ days of history are logged ({data.historyDays}/30 days).
            </span>
            <span className="font-mono">Weights: 30 / 25 / 25 / 20</span>
          </div>
        </div>

        {/* Alternative.me Comparison Bar */}
        <div className="card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider font-semibold text-[var(--text-muted)]">
              Alternative.me Comparison
            </p>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-4xl font-bold font-mono text-[var(--text-primary)]">
                {latest?.altme_fng ?? '—'}
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                / 100 ({latest?.altme_fng_day ?? '—'})
              </span>
            </div>
            <p className="mt-2 inline-block px-2 py-0.5 rounded border border-[var(--border-color)] text-[11px] font-medium text-[var(--text-secondary)] bg-[var(--bg-tertiary)]">
              third-party reference, separate uncalibrated scale
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="w-full h-2.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
              <div
                className="h-full bg-[var(--danger)] transition-all"
                style={{ width: `${Math.max(0, Math.min(100, latest?.altme_fng ?? 0))}%` }}
              />
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
              Alternative.me relies 50% on backward-looking price math and 15% paused survey; never scored inside UrsaDeFi composite.
            </p>
          </div>
        </div>
      </section>

      {/* AI Market Brief (Gemini Free Tier) */}
      <section className="card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">AI Pillar Brief (Gemini)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Cached 15-minute telemetry summary of the four pillars above. Informational only, not financial advice.
            </p>
          </div>
          <button
            type="button"
            disabled={briefState.loading || !latest}
            onClick={() => void loadGeminiBrief()}
            className="px-3.5 py-1.5 rounded-full border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition disabled:opacity-50"
          >
            {briefState.loading ? 'Summarizing…' : briefState.data?.brief ? 'Refresh brief' : 'Generate AI brief'}
          </button>
        </div>
        {briefState.error && <p className="text-xs text-[var(--danger)]">{briefState.error}</p>}
        {briefState.data && !briefState.data.configured && (
          <p className="text-xs text-[var(--text-muted)]">
            Set <code className="font-mono">GEMINI_API_KEY</code> (free Google AI Studio key) to enable cached Gemini market briefs.
          </p>
        )}
        {briefState.data?.brief && (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm text-[var(--text-primary)]">{briefState.data.brief.headline}</strong>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {briefState.data.model} {briefState.data.cached ? '· cached' : '· live'}
              </span>
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed">{briefState.data.brief.summary}</p>
            <ul className="list-disc pl-5 space-y-1 text-[var(--text-secondary)]">
              {briefState.data.brief.drivers.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <p className="text-[var(--text-muted)] pt-1 border-t border-[var(--border-color)]">
              <strong>Watch:</strong> {briefState.data.brief.watch_item}
            </p>
          </div>
        )}
      </section>

      {/* Trend Chart */}
      <section className="card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Running Trend (UTC Grid · Displayed CT)</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Gaps mark unavailable intervals (&lt;3 live pillars) and are never interpolated.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-full border border-[var(--border-color)] p-1">
            {(['intraday', '7d', '30d', 'all'] as const).map((r) => (
              <button
                key={r}
                type="button"
                disabled={loadingRange === r}
                onClick={() => handleRangeChange(r)}
                className={`px-3 py-1 rounded-full text-xs font-medium capitalize transition ${
                  data.range === r
                    ? 'bg-[var(--brand-primary)] text-[var(--btn-primary-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
                }`}
              >
                {r === 'intraday' ? 'Intraday' : r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <TrendChart series={data.series} altmeDaily={data.altmeDaily} />
      </section>

      {/* Four Pillar Cards */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Four Scored Pillars (Fixed Weights 30 / 25 / 25 / 20)</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PILLAR_META.map((meta) => {
            const p = pillars?.[meta.key];
            const extra = (p?.extra ?? {}) as Record<string, unknown>;
            return (
              <article key={meta.key} className="card rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-sm text-[var(--text-primary)]">{meta.title}</h3>
                    <p className="text-xs text-[var(--text-muted)]">Weight: {meta.weight}%</p>
                  </div>
                  <StatusBadge status={p?.status ?? 'dropped'} />
                </div>

                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="text-3xl font-bold font-mono text-[var(--brand-primary)]">
                    {p?.score != null ? Number(p.score).toFixed(1) : '—'}
                  </span>
                  {meta.key === 'x' && extra.n != null && (
                    <span className="text-xs font-mono text-[var(--text-secondary)]">
                      N={String(extra.n)} {extra.band95 != null ? `(±${String(extra.band95)} pts 95%)` : ''}
                    </span>
                  )}
                  {meta.key === 'etf' && (
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
                      non-primary
                    </span>
                  )}
                </div>

                {meta.key === 'x' && (extra.x_status != null || extra.trends_status != null) && (
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                    <span className="px-2 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
                      X posts:{' '}
                      {extra.x_score != null ? `${Number(extra.x_score).toFixed(1)} (${String(extra.x_status)})` : String(extra.x_status ?? 'offline')}
                    </span>
                    <span className="px-2 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-tertiary)] text-[var(--text-secondary)]">
                      Google Trends:{' '}
                      {extra.trends_score != null
                        ? `${Number(extra.trends_score).toFixed(1)} (${String(extra.trends_status)})`
                        : String(extra.trends_status ?? 'offline')}
                    </span>
                  </div>
                )}

                {meta.key === 'x' && (extra.google_trends as GoogleTrendsSnapshot | undefined)?.terms?.length ? (
                  <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono text-[var(--text-muted)]">
                    {(extra.google_trends as GoogleTrendsSnapshot).terms.map((t) => (
                      <span
                        key={t.term}
                        className="px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]"
                      >
                        {t.term} ({t.role === 'greed' ? '+' : '-'}):{' '}
                        {t.ratio != null
                          ? `${t.ratio >= 1 ? '+' : ''}${Math.round((t.ratio - 1) * 100)}% vs 7d`
                          : Math.round(t.sum)}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="text-xs text-[var(--text-secondary)] space-y-1">
                  <p>
                    Data as of:{' '}
                    <span className="font-mono text-[var(--text-primary)]">
                      {formatCentralTime(p?.source_time_utc ?? p?.fetched_utc)}
                    </span>
                  </p>
                  {p?.n_or_liquidity != null && (
                    <p>
                      Sample / Liquidity: <span className="font-mono">{String(p.n_or_liquidity)}</span>
                    </p>
                  )}
                  {p?.note && <p className="text-[var(--text-muted)] leading-relaxed">{p.note}</p>}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Separate Read-Only Kalshi CFTC Cross-Check Chart (0% weight) */}
      <KalshiCrossCheckChart latest={latest} series={data.series} xcheckStatus={xcheckStatus} />

      {/* Collapsible Methodology & Audit Drawer */}
      {drawerOpen && (
        <section className="card rounded-2xl p-5 space-y-5 text-xs sm:text-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Methodology, Keywords &amp; Audit Notes (rev4)</h2>
            <Link href="/whitepaper/btc-sentiment-index" className="text-xs text-[var(--brand-primary)] underline">
              Full White Paper →
            </Link>
          </div>

          <div className="space-y-2 text-[var(--text-secondary)]">
            <p>
              <strong>Composite &amp; Pillar 1 / Pillar 4:</strong> Weights are fixed at 30% social &amp; search intent
              (50/50 blend of X buy/sell posts + self-normalised 7-day Google Trends surge score comparing trailing 24h vs
              prior 6-day baseline independently for bull vs bear terms, with explicitly disclosed single-feed fallback if
              one sub-feed is offline), 25% US spot ETF flows, 25% derivatives (7d settled multi-venue funding +
              constant-90d basis vs NY Fed SOFR), and 20% prediction markets (Polymarket&apos;s international monthly
              touch ladder using log-symmetric targets from Binance BTC/USDT with driftless neutral correction{' '}
              <code className="px-1 rounded bg-[var(--bg-tertiary)]">1/(1+e^k)</code>).
            </p>
            <p>
              <strong>rev2 → rev3 audit change:</strong> A 60/40 Polymarket/Kalshi race-contract blend tested in rev2 was
              rejected after SuperGrok red-team review found thin asks (~$620), twitchy quote moves, and rapid rollover cliffs.
              Kalshi (KalshiEX LLC, CFTC PR 8302-20) is strictly read-only at 0% weight. The cross-check strike is chosen
              live from open month and year minimum markets: 10-25% log-below Coinbase spot, closest to 15% below, matching
              an open Polymarket downside contract. If that band is empty, the nearest qualifying strike under spot is used.
              It is not pinned to a dollar strike, ticker, or year.
            </p>
          </div>

          <div>
            <h3 className="font-semibold mb-2">Published X Keyword Queries ({X_QUERY_VERSION})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">ID</th>
                    <th className="py-1.5 pr-3">Role</th>
                    <th className="py-1.5">Query</th>
                  </tr>
                </thead>
                <tbody>
                  {X_QUERIES_V1.map((q) => (
                    <tr key={q.id} className="border-b border-[var(--border-color)]">
                      <td className="py-1.5 pr-3 font-mono">{q.id}</td>
                      <td className="py-1.5 pr-3">{q.role}</td>
                      <td className="py-1.5 font-mono text-[11px] break-all text-[var(--text-muted)]">{q.query}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-2">Published Google Trends Keywords ({GOOGLE_TRENDS_VERSION})</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">Keyword</th>
                    <th className="py-1.5 pr-3">Role</th>
                    <th className="py-1.5">Purpose</th>
                  </tr>
                </thead>
                <tbody>
                  {GOOGLE_TRENDS_KEYWORDS_V1.map((k) => (
                    <tr key={k.term} className="border-b border-[var(--border-color)]">
                      <td className="py-1.5 pr-3 font-mono">{k.term}</td>
                      <td className="py-1.5 pr-3">{k.role}</td>
                      <td className="py-1.5 text-[var(--text-muted)]">{k.label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-2">Data Sources</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-color)] text-[var(--text-muted)]">
                    <th className="py-1.5 pr-3">Feed</th>
                    <th className="py-1.5 pr-3">Source</th>
                    <th className="py-1.5">Classification</th>
                  </tr>
                </thead>
                <tbody>
                  {SOURCES_LIST.map((s) => (
                    <tr key={s.data} className="border-b border-[var(--border-color)]">
                      <td className="py-1.5 pr-3">{s.data}</td>
                      <td className="py-1.5 pr-3">
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--brand-primary)] underline"
                        >
                          {s.source}
                        </a>
                      </td>
                      <td className="py-1.5 text-[var(--text-muted)]">{s.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Required Disclaimer Footer */}
      <footer className="pt-4 border-t border-[var(--border-color)] text-xs text-[var(--text-muted)] space-y-2">
        <p className="text-[var(--text-secondary)]">
          Experimental prototype. Not financial advice. Not calibrated. Weights are judgment-based. Alternative.me is a
          third-party reference. 30-day history required before labels.
        </p>
        <p>
          Sources: Coinbase BTC-USD · Binance BTC/USDT (data-api.binance.vision) · Farside Investors (non-primary) · OKX,
          Deribit, Kraken Futures · NY Fed SOFR · Polymarket Gamma API (Polymarket&apos;s international markets) · Kalshi
          public API v2 (0% cross-check) · X API v2 (posts) + Google Trends · Alternative.me (reference).
        </p>
      </footer>
    </div>
  );
}
