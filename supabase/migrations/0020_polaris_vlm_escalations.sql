-- 0020_polaris_vlm_escalations.sql
-- Adds Human-in-the-Loop escalation queue and VLM training flywheel audit table
-- for Polaris One universal agentic transaction scanning (Gemma 4 Apache 2.0).
-- Service-role only. RLS enabled with zero anon/authenticated policies. Idempotent.

begin;

create table if not exists public.polaris_escalations (
  case_id text primary key,
  store_scope text not null,
  tenant_id text not null,
  receipt_jti text not null,
  domain text not null check (domain in ('erp_sap', 'crm_salesforce', 'ap_invoice', 'payment_rail', 'browser_agent', 'custom')),
  source_system text not null default 'generic',
  agent_id text not null,
  action_type text not null,
  counterparty text not null,
  destination text not null,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null,
  mode text not null check (mode in ('shadow', 'enforce')),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  summary text not null,
  vlm_model text not null,
  vlm_confidence numeric(4, 3) not null,
  findings_json jsonb not null default '{}'::jsonb,
  evidence_sha256 text not null,
  reviewer_id text,
  reviewer_notes text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists polaris_escalations_scope_status_idx
  on public.polaris_escalations (store_scope, status, created_at desc);

create table if not exists public.polaris_vlm_flywheel (
  id uuid primary key default gen_random_uuid(),
  case_id text not null references public.polaris_escalations(case_id) on delete cascade,
  store_scope text not null,
  human_decision text not null check (human_decision in ('APPROVED', 'REJECTED')),
  target_vlm_vote text not null check (target_vlm_vote in ('CLEAN', 'FAIL')),
  reviewer_id text not null,
  reviewer_notes text,
  forwarded_to_vlm boolean not null default false,
  created_at timestamptz not null default now()
);

do $$
declare
  t text;
  r record;
begin
  foreach t in array array[
    'polaris_escalations',
    'polaris_vlm_flywheel'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    for r in
      select policyname
      from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy if exists %I on public.%I', r.policyname, t);
    end loop;
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

commit;
