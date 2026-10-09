-- Minimum invoice: $25 service subtotal (MIN_INVOICE_AMOUNT_USD in src/lib/constants.ts).
-- The invoices table stores only `total` (= subtotal + 1% platform fee), so a $25
-- subtotal is a $25.25 total. NOT VALID: applies to new inserts/updates only, so
-- existing small invoices are not rejected retroactively.
alter table public.invoices
  drop constraint if exists invoices_min_total_chk;
alter table public.invoices
  add constraint invoices_min_total_chk check (total >= 25.25) not valid;
