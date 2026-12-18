-- 0014_btc_sentiment.sql: UrsaDeFi Real-Time BTC Sentiment Index v3 (2026-12-17 rev3, Pillar 4 = Polymarket international only; Kalshi = read-only cross-check columns)
-- Public, non-personal market data. Reads: anon/authenticated may SELECT. Writes: server only (service role / secret key).
begin;

-- One row per 15-minute tick
create table if not exists public.btc_sentiment_ticks (
  id                   bigint generated always as identity primary key,
  tick_utc             timestamptz not null,              -- floored to the 15-min grid, UTC
  computed_utc         timestamptz not null default now(),
  method_version       text not null default 'v3.0',
  composite            numeric(5,2),                      -- null when < 3 live pillars
  composite_status     text not null check (composite_status in ('live','degraded','unavailable')),
  live_pillars         smallint not null check (live_pillars between 0 and 4),
  weights_used         jsonb not null,                    -- e.g. {"x":30,"etf":25,"deriv":25,"pm":20}
  dropped_reasons      jsonb not null default '{}'::jsonb,
  -- pillars: each {score, status: live|stale|dropped, source_url, source_time_utc, fetched_utc, n_or_liquidity, note}
  x_pillar             jsonb not null,
  etf_pillar           jsonb not null,
  deriv_pillar         jsonb not null,
  pm_pillar            jsonb not null,                    -- v3: Pillar 4 = Polymarket international, neutral-corrected
  -- v3 read-only Kalshi CFTC cross-check (weight 0%, never enters composite or Pillar 4)
  kalshi_xcheck        jsonb,
  kalshi_xcheck_ticker text,
  kalshi_xcheck_strike numeric(14,2),
  kalshi_xcheck_mid    numeric(6,4),
  pm_xcheck_mid        numeric(6,4),
  divergence_pp        numeric(5,1),
  xcheck_status        text check (xcheck_status in ('aligned','divergent','unavailable')),
  xcheck_coinbase_spot numeric(14,2),
  btc_coinbase         numeric(14,2),
  btc_binance          numeric(14,2),
  altme_fng            smallint,                          -- benchmark only, never scored
  altme_fng_day        date,
  unique (tick_utc, method_version)
);

-- Seed example (reference values from the rev3 prototype run, 2026-12-17 2:58 PM CT = 20:58 UTC).
-- Pillar 4 = neutral-corrected Polymarket 46.4; composite = 0.30*46.0 + 0.25*10.6 + 0.25*41.0 + 0.20*46.4 = 35.98 -> 35.98 stored, 36.0 displayed.
insert into public.btc_sentiment_ticks
  (tick_utc, method_version, composite, composite_status, live_pillars, weights_used,
   x_pillar, etf_pillar, deriv_pillar, pm_pillar,
   kalshi_xcheck_ticker, kalshi_xcheck_strike, kalshi_xcheck_mid, pm_xcheck_mid, divergence_pp, xcheck_status, xcheck_coinbase_spot,
   btc_coinbase, btc_binance, altme_fng, altme_fng_day)
values
  ('2026-12-17T20:45:00Z', 'v3.0', 35.98, 'live', 4, '{"x":30,"etf":25,"deriv":25,"pm":20}'::jsonb,
   '{"score":46.0,"status":"live"}'::jsonb, '{"score":10.6,"status":"live"}'::jsonb,
   '{"score":41.0,"status":"live"}'::jsonb, '{"score":46.4,"status":"live","venue":"polymarket_international"}'::jsonb,
   'KXBTCMINY-27JAN01-40000.00', 40000, 0.3050, 0.3190, -1.4, 'aligned', 46046.75,
   46052.10, 46095.36, 8, '2026-12-17')
on conflict (tick_utc, method_version) do nothing;

create index if not exists btc_sentiment_ticks_tick_idx on public.btc_sentiment_ticks (tick_utc desc);

-- Hourly X buckets (UTC hour start)
create table if not exists public.btc_sentiment_x_hourly (
  hour_utc       timestamptz primary key,
  greed_count    integer not null check (greed_count >= 0),
  fear_count     integer not null check (fear_count >= 0),
  grok_btc_total integer,
  query_version  text not null,
  source         text not null,
  ingested_utc   timestamptz not null default now()
);

-- Daily inputs kept for scaling and history
create table if not exists public.btc_sentiment_daily (
  day_utc          date primary key,
  farside_total_m  numeric(12,1),
  farside_complete boolean not null default false,
  sofr_pct         numeric(6,3),
  altme_fng        smallint,
  btc_close_utc    numeric(14,2),
  updated_utc      timestamptz not null default now()
);

-- Ops log
create table if not exists public.btc_sentiment_fetch_log (
  id          bigint generated always as identity primary key,
  at_utc      timestamptz not null default now(),
  source      text not null,
  ok          boolean not null,
  http_status integer,
  message     text
);
create index if not exists btc_sentiment_fetch_log_at_idx on public.btc_sentiment_fetch_log (at_utc desc);

-- RLS: public read of ticks/daily/x_hourly; no client writes; fetch_log server-only.
alter table public.btc_sentiment_ticks     enable row level security;
alter table public.btc_sentiment_x_hourly  enable row level security;
alter table public.btc_sentiment_daily     enable row level security;
alter table public.btc_sentiment_fetch_log enable row level security;

drop policy if exists btc_sentiment_ticks_read on public.btc_sentiment_ticks;
create policy btc_sentiment_ticks_read on public.btc_sentiment_ticks
  for select to anon, authenticated using (true);

drop policy if exists btc_sentiment_x_hourly_read on public.btc_sentiment_x_hourly;
create policy btc_sentiment_x_hourly_read on public.btc_sentiment_x_hourly
  for select to anon, authenticated using (true);

drop policy if exists btc_sentiment_daily_read on public.btc_sentiment_daily;
create policy btc_sentiment_daily_read on public.btc_sentiment_daily
  for select to anon, authenticated using (true);

revoke insert, update, delete on public.btc_sentiment_ticks, public.btc_sentiment_x_hourly,
  public.btc_sentiment_daily, public.btc_sentiment_fetch_log from anon, authenticated;
revoke all on public.btc_sentiment_fetch_log from anon, authenticated;

commit;
