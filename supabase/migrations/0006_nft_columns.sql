-- 0006_nft_columns.sql: NFT columns for server-verified mint/burn (PR #16), plus one ledger
-- tx per invoice. Production currently has NEITHER invoices.nftoken_id NOR invoices.xrpl_tx_hash,
-- so since #16 mint/burn status changes fail closed (503) until this is applied. Idempotent.

alter table public.invoices add column if not exists nftoken_id   text;
alter table public.invoices add column if not exists xrpl_tx_hash text;

-- Duplicate pre-check: abort before creating the unique index if any mint tx hash repeats.
do $$
declare d int;
begin
  select count(*) into d from (
    select upper(xrpl_tx_hash) from public.invoices
     where xrpl_tx_hash is not null
     group by upper(xrpl_tx_hash) having count(*) > 1
  ) x;
  if d > 0 then
    raise exception '0006 aborted: % duplicate xrpl_tx_hash value(s) in public.invoices; resolve them first', d;
  end if;
end $$;

create unique index if not exists invoices_xrpl_tx_hash_key
  on public.invoices (xrpl_tx_hash) where xrpl_tx_hash is not null;

-- Keep the 0003 lock.
alter table public.invoices enable row level security;
revoke all on table public.invoices from public, anon, authenticated;

-- Verify (read-only):
--   V1 expect 2 rows (nftoken_id, xrpl_tx_hash), data_type text:
--   select column_name, data_type from information_schema.columns
--    where table_schema='public' and table_name='invoices' and column_name in ('nftoken_id','xrpl_tx_hash');
--   V2 expect 1 row, indexdef contains "WHERE (xrpl_tx_hash IS NOT NULL)":
--   select indexname, indexdef from pg_indexes where schemaname='public' and indexname='invoices_xrpl_tx_hash_key';
--   V3 (0005 check) expect is_nullable 'NO' and 1 unique index row:
--   select is_nullable from information_schema.columns where table_schema='public' and table_name='invoices' and column_name='pay_token';
--   select indexname from pg_indexes where schemaname='public' and indexname='invoices_pay_token_key';

-- ROLLBACK (commented):
-- drop index if exists public.invoices_xrpl_tx_hash_key;
-- alter table public.invoices drop column if exists xrpl_tx_hash;
-- alter table public.invoices drop column if exists nftoken_id;
