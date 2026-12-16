-- 0014_saas_checkout.sql: 1st-party SaaS Checkout API, Bearer API keys, rogue-agent caps,
-- native USD (Stripe) settlement references, and signed outbound webhook delivery log.
--
-- Keeps the 0003 server-only RLS lockdown (no anon/authenticated grants) and leaves the
-- 0011 $25.12 minimum-invoice trigger untouched. Idempotent.

begin;

-- 1. Registered SaaS apps (server-to-server Bearer keys tied to the owner's XRPL wallet).
create table if not exists public.saas_apps (
  id                    text primary key,
  wallet_address        text not null,
  name                  text not null,
  api_key_prefix        text not null,
  api_key_hash          text not null unique,
  mode                  text not null default 'live' check (mode in ('live', 'test')),
  webhook_url           text,
  webhook_secret        text,
  max_invoice_usd       numeric(12,2) not null default 10000.00 check (max_invoice_usd >= 25.00),
  max_per_hour          integer not null default 60 check (max_per_hour between 1 and 10000),
  max_open_per_customer integer not null default 3 check (max_open_per_customer between 1 and 100),
  auto_waive_fee        boolean not null default true,
  active                boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists saas_apps_wallet_idx on public.saas_apps (wallet_address);

-- 2. SaaS Checkout & Fiat settlement columns on public.invoices.
alter table if exists public.invoices add column if not exists app_id text references public.saas_apps(id) on delete set null;
alter table if exists public.invoices add column if not exists external_customer_id text;
alter table if exists public.invoices add column if not exists idempotency_key text;
alter table if exists public.invoices add column if not exists checkout_metadata jsonb;
alter table if exists public.invoices add column if not exists success_url text;
alter table if exists public.invoices add column if not exists cancel_url text;
alter table if exists public.invoices add column if not exists expires_at timestamptz;
alter table if exists public.invoices add column if not exists settlement_rail text;
alter table if exists public.invoices add column if not exists fiat_session_id text;
alter table if exists public.invoices add column if not exists fiat_payment_intent_id text;
alter table if exists public.invoices add column if not exists refunded_at timestamptz;
alter table if exists public.invoices add column if not exists disputed_at timestamptz;

create unique index if not exists invoices_app_idempotency_key
  on public.invoices (app_id, idempotency_key)
  where app_id is not null and idempotency_key is not null;

create unique index if not exists invoices_fiat_session_id_key
  on public.invoices (fiat_session_id)
  where fiat_session_id is not null;

create unique index if not exists invoices_fiat_payment_intent_id_key
  on public.invoices (fiat_payment_intent_id)
  where fiat_payment_intent_id is not null;

create index if not exists invoices_app_customer_status_idx
  on public.invoices (app_id, external_customer_id, status)
  where app_id is not null;

-- 3. Signed outbound webhook delivery log (for idempotency + retries).
create table if not exists public.webhook_deliveries (
  id              uuid primary key default gen_random_uuid(),
  app_id          text not null references public.saas_apps(id) on delete cascade,
  invoice_id      text not null references public.invoices(id) on delete cascade,
  event_type      text not null,
  idempotency_key text not null unique,
  payload         jsonb not null,
  attempts        integer not null default 0,
  last_status     integer,
  last_error      text,
  delivered_at    timestamptz,
  next_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now()
);

create index if not exists webhook_deliveries_pending_idx
  on public.webhook_deliveries (next_attempt_at)
  where delivered_at is null;

-- 4. Lock down new tables (0003 pattern: server secret key only).
do $$
declare t text;
begin
  foreach t in array array['saas_apps', 'webhook_deliveries']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

commit;

-- Verify (read-only):
--   select tablename from pg_tables where schemaname='public' and tablename in ('saas_apps','webhook_deliveries');
--   select column_name from information_schema.columns where table_schema='public' and table_name='invoices'
--     and column_name in ('app_id','external_customer_id','idempotency_key','expires_at','fiat_session_id','fiat_payment_intent_id');

-- ROLLBACK (commented):
-- drop table if exists public.webhook_deliveries;
-- drop index if exists public.invoices_app_customer_status_idx;
-- drop index if exists public.invoices_fiat_payment_intent_id_key;
-- drop index if exists public.invoices_fiat_session_id_key;
-- drop index if exists public.invoices_app_idempotency_key;
-- alter table if exists public.invoices
--   drop column if exists disputed_at,
--   drop column if exists refunded_at,
--   drop column if exists fiat_payment_intent_id,
--   drop column if exists fiat_session_id,
--   drop column if exists expires_at,
--   drop column if exists cancel_url,
--   drop column if exists success_url,
--   drop column if exists checkout_metadata,
--   drop column if exists idempotency_key,
--   drop column if exists external_customer_id,
--   drop column if exists app_id;
-- drop table if exists public.saas_apps;
