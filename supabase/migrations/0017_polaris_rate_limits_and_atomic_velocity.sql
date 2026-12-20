-- 0017_polaris_rate_limits_and_atomic_velocity.sql
-- Durable demo receipts, Postgres rate/spend caps, and atomic 24h velocity
-- recording. Service-role only. RLS enabled with zero anon/authenticated policies.
-- Idempotent. Do not apply from application runtime.

begin;

create table if not exists public.polaris_demo_receipts (
  jti text primary key,
  verdict_id text not null unique,
  session_scope text not null,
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
  consumed_at timestamptz,
  constraint polaris_demo_receipts_scope_len check (char_length(session_scope) between 3 and 120)
);

create unique index if not exists polaris_demo_receipts_pass_inv_uniq
  on public.polaris_demo_receipts (session_scope, vendor_id, invoice_number_norm)
  where (verdict = 'PASS');

create unique index if not exists polaris_demo_receipts_pass_hash_uniq
  on public.polaris_demo_receipts (session_scope, invoice_hash)
  where (verdict = 'PASS');

create index if not exists polaris_demo_receipts_scope_created_idx
  on public.polaris_demo_receipts (session_scope, created_at desc);

create table if not exists public.polaris_demo_velocity_ledger (
  id uuid primary key default gen_random_uuid(),
  session_scope text not null,
  vendor_id text not null,
  jti text not null unique,
  amount_minor bigint not null check (amount_minor >= 0),
  created_at timestamptz not null default now()
);

create index if not exists polaris_demo_velocity_scope_created_idx
  on public.polaris_demo_velocity_ledger (session_scope, created_at desc);

create table if not exists public.polaris_rate_limit_events (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  created_at timestamptz not null default now(),
  constraint polaris_rate_limit_events_bucket_len check (char_length(bucket) between 3 and 200)
);

create index if not exists polaris_rate_limit_events_bucket_created_idx
  on public.polaris_rate_limit_events (bucket, created_at desc);

create table if not exists public.polaris_demo_ai_daily (
  day date primary key,
  call_count integer not null default 0 check (call_count >= 0),
  updated_at timestamptz not null default now()
);

create or replace function public.polaris_consume_rate_limit(
  p_bucket text,
  p_max integer,
  p_window_seconds integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_oldest timestamptz;
  v_retry integer;
begin
  if p_bucket is null or char_length(p_bucket) < 3 or p_max < 1 or p_window_seconds < 1 then
    return jsonb_build_object('ok', false, 'retry_after_sec', 60);
  end if;

  perform pg_advisory_xact_lock(hashtext('polaris_rl:' || p_bucket));

  delete from public.polaris_rate_limit_events
    where bucket = p_bucket
      and created_at < now() - make_interval(secs => p_window_seconds);

  select count(*), min(created_at)
    into v_count, v_oldest
    from public.polaris_rate_limit_events
    where bucket = p_bucket;

  if v_count >= p_max then
    v_retry := greatest(1, ceil(extract(epoch from (v_oldest + make_interval(secs => p_window_seconds) - now())))::integer);
    return jsonb_build_object('ok', false, 'retry_after_sec', v_retry);
  end if;

  insert into public.polaris_rate_limit_events (bucket) values (p_bucket);
  return jsonb_build_object('ok', true, 'retry_after_sec', 0);
end;
$$;

create or replace function public.polaris_consume_demo_ai_daily(
  p_max integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (timezone('utc', now()))::date;
  v_count integer;
begin
  if p_max < 1 then
    return jsonb_build_object('ok', false, 'retry_after_sec', 3600);
  end if;

  perform pg_advisory_xact_lock(hashtext('polaris_demo_ai_daily'));

  insert into public.polaris_demo_ai_daily (day, call_count)
    values (v_day, 0)
    on conflict (day) do nothing;

  select call_count into v_count
    from public.polaris_demo_ai_daily
    where day = v_day
    for update;

  if v_count >= p_max then
    return jsonb_build_object('ok', false, 'retry_after_sec', 3600);
  end if;

  update public.polaris_demo_ai_daily
    set call_count = call_count + 1, updated_at = now()
    where day = v_day;

  return jsonb_build_object('ok', true, 'retry_after_sec', 0);
end;
$$;

create or replace function public.polaris_record_pass(
  p_jti text,
  p_verdict_id text,
  p_tenant_id text,
  p_policy_id text,
  p_policy_hash text,
  p_vendor_id text,
  p_invoice_number_norm text,
  p_invoice_hash text,
  p_amount_minor bigint,
  p_currency text,
  p_payout_destination text,
  p_key_id text,
  p_receipt_json jsonb,
  p_created_at timestamptz,
  p_expires_at timestamptz,
  p_velocity_cap_minor_24h bigint,
  p_velocity_count_cap_24h integer,
  p_vendor_velocity_cap_minor_24h bigint,
  p_vendor_velocity_count_cap_24h integer
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_spend bigint;
  v_tenant_count integer;
  v_vendor_spend bigint;
  v_vendor_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('polaris_vel:' || p_tenant_id));

  if exists (
    select 1 from public.polaris_receipts
    where tenant_id = p_tenant_id
      and verdict = 'PASS'
      and (
        (vendor_id = p_vendor_id and invoice_number_norm = p_invoice_number_norm)
        or invoice_hash = p_invoice_hash
      )
  ) then
    return 'duplicate';
  end if;

  select
    coalesce(sum(amount_minor), 0),
    count(*)::integer,
    coalesce(sum(amount_minor) filter (where vendor_id = p_vendor_id), 0),
    count(*) filter (where vendor_id = p_vendor_id)::integer
  into v_tenant_spend, v_tenant_count, v_vendor_spend, v_vendor_count
  from public.polaris_velocity_ledger
  where tenant_id = p_tenant_id
    and created_at >= now() - interval '24 hours';

  if (v_tenant_spend + p_amount_minor) > p_velocity_cap_minor_24h
     or (v_vendor_spend + p_amount_minor) > p_vendor_velocity_cap_minor_24h
     or (v_tenant_count + 1) > p_velocity_count_cap_24h
     or (v_vendor_count + 1) > p_vendor_velocity_count_cap_24h then
    return 'velocity_exceeded';
  end if;

  insert into public.polaris_receipts (
    jti, verdict_id, tenant_id, policy_id, policy_hash, vendor_id, invoice_number_norm,
    invoice_hash, verdict, amount_minor, currency, payout_destination, key_id,
    receipt_json, created_at, expires_at
  ) values (
    p_jti, p_verdict_id, p_tenant_id, p_policy_id, p_policy_hash, p_vendor_id, p_invoice_number_norm,
    p_invoice_hash, 'PASS', p_amount_minor, p_currency, p_payout_destination, p_key_id,
    p_receipt_json, p_created_at, p_expires_at
  );

  insert into public.polaris_velocity_ledger (tenant_id, vendor_id, jti, amount_minor, created_at)
    values (p_tenant_id, p_vendor_id, p_jti, p_amount_minor, p_created_at);

  return 'ok';
exception
  when unique_violation then
    return 'duplicate';
end;
$$;

create or replace function public.polaris_record_demo_pass(
  p_jti text,
  p_verdict_id text,
  p_session_scope text,
  p_policy_id text,
  p_policy_hash text,
  p_vendor_id text,
  p_invoice_number_norm text,
  p_invoice_hash text,
  p_amount_minor bigint,
  p_currency text,
  p_payout_destination text,
  p_key_id text,
  p_receipt_json jsonb,
  p_created_at timestamptz,
  p_expires_at timestamptz,
  p_velocity_cap_minor_24h bigint,
  p_velocity_count_cap_24h integer,
  p_vendor_velocity_cap_minor_24h bigint,
  p_vendor_velocity_count_cap_24h integer
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_spend bigint;
  v_tenant_count integer;
  v_vendor_spend bigint;
  v_vendor_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('polaris_demo_vel:' || p_session_scope));

  if exists (
    select 1 from public.polaris_demo_receipts
    where session_scope = p_session_scope
      and verdict = 'PASS'
      and (
        (vendor_id = p_vendor_id and invoice_number_norm = p_invoice_number_norm)
        or invoice_hash = p_invoice_hash
      )
  ) then
    return 'duplicate';
  end if;

  select
    coalesce(sum(amount_minor), 0),
    count(*)::integer,
    coalesce(sum(amount_minor) filter (where vendor_id = p_vendor_id), 0),
    count(*) filter (where vendor_id = p_vendor_id)::integer
  into v_tenant_spend, v_tenant_count, v_vendor_spend, v_vendor_count
  from public.polaris_demo_velocity_ledger
  where session_scope = p_session_scope
    and created_at >= now() - interval '24 hours';

  if (v_tenant_spend + p_amount_minor) > p_velocity_cap_minor_24h
     or (v_vendor_spend + p_amount_minor) > p_vendor_velocity_cap_minor_24h
     or (v_tenant_count + 1) > p_velocity_count_cap_24h
     or (v_vendor_count + 1) > p_vendor_velocity_count_cap_24h then
    return 'velocity_exceeded';
  end if;

  insert into public.polaris_demo_receipts (
    jti, verdict_id, session_scope, policy_id, policy_hash, vendor_id, invoice_number_norm,
    invoice_hash, verdict, amount_minor, currency, payout_destination, key_id,
    receipt_json, created_at, expires_at
  ) values (
    p_jti, p_verdict_id, p_session_scope, p_policy_id, p_policy_hash, p_vendor_id, p_invoice_number_norm,
    p_invoice_hash, 'PASS', p_amount_minor, p_currency, p_payout_destination, p_key_id,
    p_receipt_json, p_created_at, p_expires_at
  );

  insert into public.polaris_demo_velocity_ledger (session_scope, vendor_id, jti, amount_minor, created_at)
    values (p_session_scope, p_vendor_id, p_jti, p_amount_minor, p_created_at);

  return 'ok';
exception
  when unique_violation then
    return 'duplicate';
end;
$$;

revoke all on function public.polaris_consume_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.polaris_consume_demo_ai_daily(integer) from public, anon, authenticated;
revoke all on function public.polaris_record_pass(text, text, text, text, text, text, text, text, bigint, text, text, text, jsonb, timestamptz, timestamptz, bigint, integer, bigint, integer) from public, anon, authenticated;
revoke all on function public.polaris_record_demo_pass(text, text, text, text, text, text, text, text, bigint, text, text, text, jsonb, timestamptz, timestamptz, bigint, integer, bigint, integer) from public, anon, authenticated;

grant execute on function public.polaris_consume_rate_limit(text, integer, integer) to service_role;
grant execute on function public.polaris_consume_demo_ai_daily(integer) to service_role;
grant execute on function public.polaris_record_pass(text, text, text, text, text, text, text, text, bigint, text, text, text, jsonb, timestamptz, timestamptz, bigint, integer, bigint, integer) to service_role;
grant execute on function public.polaris_record_demo_pass(text, text, text, text, text, text, text, text, bigint, text, text, text, jsonb, timestamptz, timestamptz, bigint, integer, bigint, integer) to service_role;

do $$
declare
  t text;
  r record;
begin
  foreach t in array array[
    'polaris_demo_receipts',
    'polaris_demo_velocity_ledger',
    'polaris_rate_limit_events',
    'polaris_demo_ai_daily'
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
