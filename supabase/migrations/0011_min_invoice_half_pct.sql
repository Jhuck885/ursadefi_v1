-- Minimum invoice threshold for the 0.5% platform fee (VERT 2026-10-27 3:36 PM CT:
-- "Ursa fee: 0.5% flat, $25 minimum invoice, no minimum fee").
--
-- The invoices table stores only `total` (= service subtotal + platform fee), so the DB
-- guard is on total. At 0.5%, a $25.00 subtotal is $25.125 before rounding. A threshold of
-- 25.12 lets $25.00 pass whether the total rounds to 25.12 or 25.13, and still rejects
-- $24.99 (25.11). The app's $25 subtotal check (src/lib/constants.ts) stays the primary gate.
--
-- Only the two trigger functions from 0002 change. The triggers themselves, their tables
-- and all rows are untouched. src/lib/__tests__/min-invoice-trigger.test.ts fails if the
-- fee rate changes without a matching migration.

create or replace function public.invoices_min_total_on_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.total is null or new.total < 25.12 then
    raise exception 'Minimum invoice is $25 (total incl. 0.5%% fee must be >= 25.12)'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create or replace function public.invoices_min_total_on_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.total >= 25.12 and (new.total is null or new.total < 25.12) then
    raise exception 'Minimum invoice is $25 (total incl. 0.5%% fee must be >= 25.12)'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
