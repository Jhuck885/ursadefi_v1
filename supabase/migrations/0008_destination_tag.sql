-- 0008_destination_tag.sql: per-invoice XRPL DestinationTag for exchange payers, and a record of
-- manual "Mark as paid". Idempotent; one transaction.
--  * destination_tag: random in 1..4294967295 (UInt32, no 0), globally unique (so also unique per
--    receiving wallet). The server sets it on create (crypto randomInt, retries on collision); the
--    column default is a fallback for any other insert path. Existing rows are backfilled.
--  * paid_manually_at: set when the owner marks an invoice paid by hand (sent/overdue -> paid_fee_due;
--    the platform fee is still owed).

begin;

alter table public.invoices add column if not exists destination_tag bigint;
alter table public.invoices add column if not exists paid_manually_at timestamptz;

alter table public.invoices drop constraint if exists invoices_destination_tag_range;
alter table public.invoices add constraint invoices_destination_tag_range
  check (destination_tag is null or destination_tag between 1 and 4294967295);

-- Backfill: random tag per existing row, retrying any collision.
do $$
declare r record; t bigint;
begin
  for r in select id from public.invoices where destination_tag is null loop
    loop
      t := 1 + floor(random() * 4294967295)::bigint;
      exit when not exists (select 1 from public.invoices where destination_tag = t);
    end loop;
    update public.invoices set destination_tag = t where id = r.id;
  end loop;
end $$;

-- Duplicate pre-check before the unique index.
do $$
declare d int;
begin
  select count(*) into d from (
    select destination_tag from public.invoices where destination_tag is not null
     group by destination_tag having count(*) > 1) x;
  if d > 0 then raise exception '0008 aborted: % duplicate destination_tag value(s)', d; end if;
end $$;

create unique index if not exists invoices_destination_tag_key on public.invoices (destination_tag);

alter table public.invoices alter column destination_tag set default (1 + floor(random() * 4294967295)::bigint);
alter table public.invoices alter column destination_tag set not null;

-- Keep the 0003 lock.
alter table public.invoices enable row level security;
revoke all on table public.invoices from public, anon, authenticated;

commit;

-- Verify (read-only):
--   V1 expect 2 rows: destination_tag bigint NO (with default), paid_manually_at timestamptz YES
--   select column_name, data_type, is_nullable, column_default from information_schema.columns
--    where table_schema='public' and table_name='invoices' and column_name in ('destination_tag','paid_manually_at');
--   V2 expect 0: select count(*) from public.invoices where destination_tag is null or destination_tag not between 1 and 4294967295;
--   V3 expect 0: select count(*) from (select destination_tag from public.invoices group by 1 having count(*) > 1) x;
--   V4 expect 1 row each: select indexname from pg_indexes where schemaname='public' and indexname='invoices_destination_tag_key';
--      select conname from pg_constraint where conrelid='public.invoices'::regclass and conname='invoices_destination_tag_range';
--   V5 expect relrowsecurity = true and no anon/authenticated grants:
--   select relrowsecurity from pg_class where oid='public.invoices'::regclass;
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_schema='public' and table_name='invoices' and grantee in ('anon','authenticated');
