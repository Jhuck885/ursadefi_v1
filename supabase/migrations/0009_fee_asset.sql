-- 0009_fee_asset.sql (optional): record which asset paid the platform fee.
-- The app works without it: resolve-fee falls back to the old update when the column is missing.
begin;
alter table if exists public.invoices add column if not exists fee_asset text;
alter table if exists public.invoices drop constraint if exists invoices_fee_asset_check;
alter table if exists public.invoices add constraint invoices_fee_asset_check check (fee_asset is null or fee_asset in ('RLUSD', 'XRP'));
commit;
-- Rollback:
-- alter table public.invoices drop constraint if exists invoices_fee_asset_check;
-- alter table public.invoices drop column if exists fee_asset;
