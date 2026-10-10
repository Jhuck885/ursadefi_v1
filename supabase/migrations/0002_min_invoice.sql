-- Minimum invoice: $25 service subtotal (MIN_INVOICE_AMOUNT_USD in src/lib/constants.ts).
-- The invoices table stores only `total` (= subtotal + 1% platform fee), so a $25
-- subtotal is a $25.25 total.
--
-- Enforced on INSERT only, via trigger (not a CHECK constraint). A CHECK, even NOT VALID,
-- is re-evaluated on every UPDATE, which would block cancelling / marking paid / editing
-- legacy invoices created before the $25 minimum. A created_at cutover in the CHECK was
-- rejected because a client could insert a backdated created_at to bypass it.
-- Updates are not checked here; the app validates edits (validateInvoiceAmount).

-- Remove the earlier draft constraint if it was ever applied.
alter table public.invoices
  drop constraint if exists invoices_min_total_chk;

create or replace function public.invoices_min_total_on_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.total is null or new.total < 25.25 then
    raise exception 'Minimum invoice is $25 (total incl. 1%% fee must be >= 25.25)'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists invoices_min_total_insert_trg on public.invoices;
create trigger invoices_min_total_insert_trg
  before insert on public.invoices
  for each row execute function public.invoices_min_total_on_insert();
