-- 0005_pay_token.sql: unguessable per-invoice pay token for payer-facing pay routes.
-- Apply BEFORE the PR deploys: the pay routes require invoices.pay_token and fail closed (503)
-- while the column is missing. Idempotent. Uses only core gen_random_uuid() (no extension).
-- Token = two random UUIDs, hex, no dashes = 64 hex chars (244 random bits).

alter table public.invoices add column if not exists pay_token text;

-- Backfill existing rows.
update public.invoices
   set pay_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
 where pay_token is null;

alter table public.invoices
  alter column pay_token set default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
alter table public.invoices alter column pay_token set not null;
create unique index if not exists invoices_pay_token_key on public.invoices (pay_token);

-- Keep the 0003 lock.
alter table public.invoices enable row level security;
revoke all on table public.invoices from public, anon, authenticated;

-- Verify (read-only):
--   V1 expect 1 row, is_nullable 'NO', default contains gen_random_uuid:
--   select column_name, is_nullable, column_default from information_schema.columns
--    where table_schema='public' and table_name='invoices' and column_name='pay_token';
--   V2 expect 0:
--   select count(*) from public.invoices where pay_token is null or length(pay_token) <> 64;
--   V3 expect 1 row (invoices_pay_token_key):
--   select indexname from pg_indexes where schemaname='public' and tablename='invoices' and indexname='invoices_pay_token_key';

-- ROLLBACK (commented):
-- drop index if exists public.invoices_pay_token_key;
-- alter table public.invoices drop column if exists pay_token;
