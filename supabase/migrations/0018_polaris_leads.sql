-- 0018_polaris_leads.sql
-- Polaris One optional work-email capture from /products/polaris-one.
-- Service-role insert only. RLS on, with no anon or authenticated policies (no public read).
-- Idempotent. Staged for review. This migration is not applied by the application.

begin;

create table if not exists public.polaris_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  work_email text not null,
  email_domain text not null,
  receipt_jti text,
  verdict text,
  source text not null default 'verdict',
  source_path text not null default '/products/polaris-one',
  user_agent text
);

alter table public.polaris_leads drop constraint if exists polaris_leads_work_email_key;
alter table public.polaris_leads
  add constraint polaris_leads_work_email_key unique (work_email);

alter table public.polaris_leads drop constraint if exists polaris_leads_work_email_normalized;
alter table public.polaris_leads
  add constraint polaris_leads_work_email_normalized
  check (work_email = lower(btrim(work_email)));

alter table public.polaris_leads drop constraint if exists polaris_leads_work_email_len;
alter table public.polaris_leads
  add constraint polaris_leads_work_email_len
  check (char_length(work_email) <= 254);

alter table public.polaris_leads drop constraint if exists polaris_leads_email_domain_len;
alter table public.polaris_leads
  add constraint polaris_leads_email_domain_len
  check (char_length(email_domain) <= 253);

alter table public.polaris_leads drop constraint if exists polaris_leads_source_check;
alter table public.polaris_leads
  add constraint polaris_leads_source_check
  check (source in ('verdict', 'pdf_limit'));

alter table public.polaris_leads drop constraint if exists polaris_leads_verdict_check;
alter table public.polaris_leads
  add constraint polaris_leads_verdict_check
  check (verdict is null or verdict in ('PASS', 'FAIL', 'ESCALATE'));

alter table public.polaris_leads drop constraint if exists polaris_leads_receipt_jti_len;
alter table public.polaris_leads
  add constraint polaris_leads_receipt_jti_len
  check (receipt_jti is null or char_length(receipt_jti) <= 128);

alter table public.polaris_leads enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'polaris_leads'
  loop
    execute format('drop policy if exists %I on public.polaris_leads', r.policyname);
  end loop;
end $$;

revoke all on table public.polaris_leads from public, anon, authenticated;

commit;
