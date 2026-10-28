-- 0012_payer.sql: who settled the client payment (agent vs human).
-- Apply LOCALLY for Batch 2 e2e. On production apply at release (not by Ship).
-- Idempotent. Nullable: legacy / exchange paths leave it null until a later write.
-- Values: 'agent' | 'human'. Anything else is rejected by the CHECK.

alter table public.invoices
  add column if not exists payer text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'invoices_payer_chk'
       and conrelid = 'public.invoices'::regclass
  ) then
    alter table public.invoices
      add constraint invoices_payer_chk
      check (payer is null or payer in ('agent', 'human'));
  end if;
end $$;

-- Keep the 0003 lock.
alter table public.invoices enable row level security;
revoke all on table public.invoices from public, anon, authenticated;

-- Verify (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema='public' and table_name='invoices' and column_name='payer';
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--    where conrelid='public.invoices'::regclass and conname='invoices_payer_chk';
