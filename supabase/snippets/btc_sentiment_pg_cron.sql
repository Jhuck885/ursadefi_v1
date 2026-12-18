-- Optional 15-minute / hourly scheduler for Supabase Pro or pg_cron + pg_net
-- (Vercel Hobby accounts restrict Vercel Crons to daily schedules; vercel.json
-- keeps a daily 12:00 / 12:05 UTC fallback so preview/prod deploy cleanly on Hobby.)
--
-- Prerequisites in Supabase SQL Editor (after applying 0014_btc_sentiment.sql):
--   1. Ensure pg_cron and pg_net extensions are enabled.
--   2. Store CRON_SECRET in Supabase Vault or replace <YOUR_CRON_SECRET> below.
--   3. Replace <YOUR_SITE_URL> (e.g. https://www.ursadefi.com).
--
-- Run 15-minute core index refresh (Derivatives, Polymarket, Kalshi cross-check, Farside ETF, and 4h auto-refreshed Google Trends):
select cron.schedule(
  'ursadefi_btc_sentiment_core_15m',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := '<YOUR_SITE_URL>/api/cron/btc-sentiment',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <YOUR_CRON_SECRET>'
    ),
    timeout_milliseconds := 25000
  );
  $$
);

-- Run every-2h X posts recent-counts ingest at minute :05 UTC (24 calls/day across 2 queries):
select cron.schedule(
  'ursadefi_btc_sentiment_x_hourly',
  '5 */2 * * *',
  $$
  select net.http_get(
    url := '<YOUR_SITE_URL>/api/cron/btc-sentiment-x',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <YOUR_CRON_SECRET>'
    ),
    timeout_milliseconds := 25000
  );
  $$
);
