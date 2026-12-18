-- 0015_polaris_pilot_requests.sql
-- Polaris One shadow-mode pilot requests.
-- Service-role insert only. RLS on, with no anon or authenticated policies (no public read).
-- Idempotent. Staged for review. This migration is not applied by the application.

begin;

create table if not exists public.polaris_pilot_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  work_email text not null,
  company text not null,
  monthly_invoice_volume text not null,
  notes text,
  source_path text,
  user_agent text
);

alter table public.polaris_pilot_requests drop constraint if exists polaris_pilot_requests_volume_check;
alter table public.polaris_pilot_requests
  add constraint polaris_pilot_requests_volume_check
  check (monthly_invoice_volume in ('<500', '500-5,000', '5,000+'));

alter table public.polaris_pilot_requests drop constraint if exists polaris_pilot_requests_email_len;
alter table public.polaris_pilot_requests
  add constraint polaris_pilot_requests_email_len
  check (char_length(work_email) between 3 and 254);

alter table public.polaris_pilot_requests drop constraint if exists polaris_pilot_requests_company_len;
alter table public.polaris_pilot_requests
  add constraint polaris_pilot_requests_company_len
  check (char_length(company) between 1 and 160);

alter table public.polaris_pilot_requests drop constraint if exists polaris_pilot_requests_notes_len;
alter table public.polaris_pilot_requests
  add constraint polaris_pilot_requests_notes_len
  check (notes is null or char_length(notes) <= 1000);

alter table public.polaris_pilot_requests enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'polaris_pilot_requests'
  loop
    execute format('drop policy if exists %I on public.polaris_pilot_requests', r.policyname);
  end loop;
end $$;

revoke all on table public.polaris_pilot_requests from public, anon, authenticated;

commit;
