-- 0010_fee_waiver.sql: audit columns for the admin-only platform-fee waiver.
-- A waiver sets fee_paid_at (so every fee-paid check treats it as paid) plus these two columns.
-- Required for the Waive fee button; without them the waive route refuses (503) and writes nothing.
begin;
alter table if exists public.invoices add column if not exists fee_waived_at timestamptz;
alter table if exists public.invoices add column if not exists fee_waived_by text;
alter table if exists public.invoices drop constraint if exists invoices_fee_waiver_check;
alter table if exists public.invoices add constraint invoices_fee_waiver_check
  check ((fee_waived_at is null) = (fee_waived_by is null) and (fee_waived_at is null or fee_paid_at is not null));
commit;
-- Rollback:
-- alter table public.invoices drop constraint if exists invoices_fee_waiver_check;
-- alter table public.invoices drop column if exists fee_waived_by;
-- alter table public.invoices drop column if exists fee_waived_at;
