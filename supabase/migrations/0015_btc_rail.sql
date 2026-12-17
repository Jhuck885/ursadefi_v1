-- 0015_btc_rail.sql: Native Bitcoin (BTC) settlement rail via watch-only BIP84 XPUB/ZPUB
-- derivation + Mempool/Blockstream verification. 0% processor fee, 0% conversion fee.
-- Keeps 0003 server-only RLS lockdown. Idempotent.

begin;

-- 1. Seller's watch-only Bitcoin extended public key & monotonic child index.
alter table if exists public.profiles add column if not exists btc_xpub text;
alter table if exists public.profiles add column if not exists btc_next_index integer not null default 0;

alter table if exists public.profiles drop constraint if exists profiles_btc_next_index_chk;
alter table if exists public.profiles add constraint profiles_btc_next_index_chk
  check (btc_next_index >= 0);

-- 2. Per-invoice BTC address, locked satoshi quote, and confirmed txid.
alter table if exists public.invoices add column if not exists btc_address text;
alter table if exists public.invoices add column if not exists btc_derivation_index integer;
alter table if exists public.invoices add column if not exists btc_sats bigint;
alter table if exists public.invoices add column if not exists btc_quote_rate numeric(18,2);
alter table if exists public.invoices add column if not exists btc_quote_expires_at timestamptz;
alter table if exists public.invoices add column if not exists btc_txid text;
alter table if exists public.invoices add column if not exists btc_confirmations integer;

create unique index if not exists invoices_btc_address_key
  on public.invoices (btc_address)
  where btc_address is not null;

create unique index if not exists invoices_btc_txid_key
  on public.invoices (btc_txid)
  where btc_txid is not null;

commit;

-- Verify (read-only):
--   select column_name from information_schema.columns where table_schema='public' and table_name='profiles' and column_name in ('btc_xpub','btc_next_index');
--   select column_name from information_schema.columns where table_schema='public' and table_name='invoices' and column_name in ('btc_address','btc_sats','btc_txid');

-- ROLLBACK (commented):
-- drop index if exists public.invoices_btc_txid_key;
-- drop index if exists public.invoices_btc_address_key;
-- alter table if exists public.invoices
--   drop column if exists btc_confirmations,
--   drop column if exists btc_txid,
--   drop column if exists btc_quote_expires_at,
--   drop column if exists btc_quote_rate,
--   drop column if exists btc_sats,
--   drop column if exists btc_derivation_index,
--   drop column if exists btc_address;
-- alter table if exists public.profiles drop constraint if exists profiles_btc_next_index_chk;
-- alter table if exists public.profiles drop column if exists btc_next_index, drop column if exists btc_xpub;
