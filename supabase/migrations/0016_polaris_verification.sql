-- 0016_polaris_verification.sql
-- Polaris One v1 Postgres persistence: tenants, API keys, server-bound policies,
-- signed verification receipts (with single-use consume & PASS duplicate locks),
-- and 24h rolling velocity ledger.
-- Service-role only. RLS enabled with zero anon/authenticated policies. Idempotent.

begin;

create table if not exists public.polaris_tenants (
  tenant_id text primary key,
  name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  constraint polaris_tenants_id_len check (char_length(tenant_id) between 3 and 80),
  constraint polaris_tenants_name_len check (char_length(name) between 1 and 160),
  constraint polaris_tenants_status_check check (status in ('active', 'suspended'))
);

create table if not exists public.polaris_api_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null references public.polaris_tenants(tenant_id) on delete cascade,
  key_prefix text not null,
  key_hash text not null unique,
  label text not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint polaris_api_keys_prefix_len check (char_length(key_prefix) between 4 and 24),
  constraint polaris_api_keys_hash_len check (char_length(key_hash) = 64),
  constraint polaris_api_keys_label_len check (char_length(label) between 1 and 120)
);

create index if not exists polaris_api_keys_tenant_idx
  on public.polaris_api_keys (tenant_id);

create table if not exists public.polaris_policies (
  policy_id text primary key,
  tenant_id text not null references public.polaris_tenants(tenant_id) on delete cascade,
  vendor_id text not null,
  vendor_name text not null,
  payout_destination text not null,
  currency text not null,
  require_po boolean not null default true,
  po_number text,
  po_amount_minor bigint not null check (po_amount_minor >= 0),
  auto_pay_cap_minor bigint not null check (auto_pay_cap_minor >= 0),
  velocity_cap_minor_24h bigint not null check (velocity_cap_minor_24h >= 0),
  velocity_count_cap_24h integer not null check (velocity_count_cap_24h >= 0),
  vendor_velocity_cap_minor_24h bigint not null check (vendor_velocity_cap_minor_24h >= 0),
  vendor_velocity_count_cap_24h integer not null check (vendor_velocity_count_cap_24h >= 0),
  rules_version text not null default 'polaris-rules-v1.0.0',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint polaris_policies_id_len check (char_length(policy_id) between 3 and 80),
  constraint polaris_policies_vendor_id_len check (char_length(vendor_id) between 1 and 120),
  constraint polaris_policies_vendor_name_len check (char_length(vendor_name) between 1 and 200),
  constraint polaris_policies_payout_len check (char_length(payout_destination) between 1 and 200),
  constraint polaris_policies_currency_len check (char_length(currency) between 3 and 10)
);

create index if not exists polaris_policies_tenant_idx
  on public.polaris_policies (tenant_id, policy_id);

create table if not exists public.polaris_receipts (
  jti text primary key,
  verdict_id text not null unique,
  tenant_id text not null references public.polaris_tenants(tenant_id) on delete restrict,
  policy_id text not null,
  policy_hash text not null,
  vendor_id text not null,
  invoice_number_norm text not null,
  invoice_hash text not null,
  verdict text not null check (verdict in ('PASS', 'FAIL', 'ESCALATE')),
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null,
  payout_destination text not null,
  key_id text,
  receipt_json jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create unique index if not exists polaris_receipts_pass_inv_uniq
  on public.polaris_receipts (tenant_id, vendor_id, invoice_number_norm)
  where (verdict = 'PASS');

create unique index if not exists polaris_receipts_pass_hash_uniq
  on public.polaris_receipts (tenant_id, invoice_hash)
  where (verdict = 'PASS');

create index if not exists polaris_receipts_tenant_created_idx
  on public.polaris_receipts (tenant_id, created_at desc);

create table if not exists public.polaris_velocity_ledger (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null references public.polaris_tenants(tenant_id) on delete restrict,
  vendor_id text not null,
  jti text not null unique references public.polaris_receipts(jti) on delete cascade,
  amount_minor bigint not null check (amount_minor >= 0),
  created_at timestamptz not null default now()
);

create index if not exists polaris_velocity_ledger_tenant_created_idx
  on public.polaris_velocity_ledger (tenant_id, created_at desc);

create index if not exists polaris_velocity_ledger_vendor_created_idx
  on public.polaris_velocity_ledger (tenant_id, vendor_id, created_at desc);

do $$
declare
  t text;
  r record;
begin
  foreach t in array array[
    'polaris_tenants',
    'polaris_api_keys',
    'polaris_policies',
    'polaris_receipts',
    'polaris_velocity_ledger'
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
