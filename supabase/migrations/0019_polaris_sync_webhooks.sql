-- 0019_polaris_sync_webhooks.sql
-- polaris-sync Stage 2: tenant webhooks, schema release log, delivery log.
-- Service-role only. RLS enabled with zero anon/authenticated policies. Idempotent.
-- Do not apply from application runtime.

begin;

create table if not exists public.polaris_sync_webhooks (
  id uuid primary key,
  tenant_id text not null references public.polaris_tenants(tenant_id) on delete cascade,
  url text not null,
  description text,
  events text[] not null default array['schema.changed']::text[],
  pinned_schema_version text,
  status text not null default 'active',
  disabled_reason text,
  secret_ciphertext text not null,
  secret_version integer not null default 1,
  previous_secret_ciphertext text,
  previous_secret_version integer,
  previous_secret_expires_at timestamptz,
  consecutive_failures integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_url_len;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_url_len
  check (char_length(url) between 12 and 2048);
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_url_https;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_url_https
  check (url like 'https://%');
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_description_len;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_description_len
  check (description is null or char_length(description) <= 200);
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_events_check;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_events_check
  check (events = array['schema.changed']::text[]);
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_pinned_format;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_pinned_format
  check (pinned_schema_version is null or pinned_schema_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$');
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_status_check;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_status_check
  check (status in ('active', 'paused', 'disabled'));
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_secret_len;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_secret_len
  check (char_length(secret_ciphertext) between 16 and 1024
     and (previous_secret_ciphertext is null or char_length(previous_secret_ciphertext) between 16 and 1024));
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_secret_version_check;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_secret_version_check
  check (secret_version >= 1 and (previous_secret_version is null or previous_secret_version >= 1));
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_previous_pair;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_previous_pair
  check ((previous_secret_ciphertext is null) = (previous_secret_expires_at is null)
     and (previous_secret_ciphertext is null) = (previous_secret_version is null));
alter table public.polaris_sync_webhooks drop constraint if exists polaris_sync_webhooks_failures_check;
alter table public.polaris_sync_webhooks add constraint polaris_sync_webhooks_failures_check
  check (consecutive_failures >= 0);

create index if not exists polaris_sync_webhooks_tenant_idx
  on public.polaris_sync_webhooks (tenant_id) where deleted_at is null;

create table if not exists public.polaris_sync_schema_releases (
  seq bigint generated always as identity,
  schema_version text not null,
  openapi_sha256 text not null,
  previous_schema_version text,
  breaking boolean not null default false,
  dispatched_at timestamptz not null default now(),
  primary key (schema_version, openapi_sha256)
);

alter table public.polaris_sync_schema_releases drop constraint if exists polaris_sync_schema_releases_version_format;
alter table public.polaris_sync_schema_releases add constraint polaris_sync_schema_releases_version_format
  check (schema_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}\.[0-9]+$');
alter table public.polaris_sync_schema_releases drop constraint if exists polaris_sync_schema_releases_hash_format;
alter table public.polaris_sync_schema_releases add constraint polaris_sync_schema_releases_hash_format
  check (openapi_sha256 ~ '^[0-9a-f]{64}$');

create unique index if not exists polaris_sync_schema_releases_seq_idx
  on public.polaris_sync_schema_releases (seq);

create table if not exists public.polaris_sync_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.polaris_sync_webhooks(id) on delete cascade,
  tenant_id text not null references public.polaris_tenants(tenant_id) on delete cascade,
  event_id text not null,
  event_type text not null,
  schema_version text not null,
  openapi_sha256 text not null,
  drift text not null,
  payload jsonb not null,
  attempt integer not null default 0,
  status text not null default 'pending',
  last_http_status integer,
  last_error text,
  attempt_history jsonb not null default '[]'::jsonb,
  next_retry_at timestamptz default now(),
  claimed_until timestamptz,
  claim_token uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (webhook_id, event_id)
);

alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_event_id_format;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_event_id_format
  check (event_id ~ '^evt_[0-9a-f]{32}$');
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_event_type_check;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_event_type_check
  check (event_type in ('schema.changed', 'sync.ping'));
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_hash_format;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_hash_format
  check (openapi_sha256 ~ '^[0-9a-f]{64}$');
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_drift_check;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_drift_check
  check (drift in ('none', 'additive', 'breaking'));
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_attempt_check;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_attempt_check
  check (attempt >= 0 and attempt <= 6);
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_status_check;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_status_check
  check (status in ('pending', 'delivered', 'retrying', 'failed'));
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_history_check;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_history_check
  check (jsonb_typeof(attempt_history) = 'array' and jsonb_array_length(attempt_history) <= 6);
alter table public.polaris_sync_deliveries drop constraint if exists polaris_sync_deliveries_error_len;
alter table public.polaris_sync_deliveries add constraint polaris_sync_deliveries_error_len
  check (last_error is null or char_length(last_error) <= 64);

create index if not exists polaris_sync_deliveries_due_idx
  on public.polaris_sync_deliveries (status, next_retry_at);
create index if not exists polaris_sync_deliveries_webhook_idx
  on public.polaris_sync_deliveries (webhook_id, created_at desc);
create index if not exists polaris_sync_deliveries_tenant_idx
  on public.polaris_sync_deliveries (tenant_id, created_at desc);

-- Delivery log model: ONE row per (webhook_id, event_id). Each attempt increments
-- attempt, sets status / last_http_status / last_error / next_retry_at, and appends
-- {"attempt": n, "at": "...", "http_status": n|null, "error": "..."|null} to
-- attempt_history (max 6 entries, enforced above).

-- Atomic create with per-tenant caps.
create or replace function public.polaris_sync_create_webhook(
  p_id uuid,
  p_tenant_id text,
  p_url text,
  p_description text,
  p_events text[],
  p_pinned_schema_version text,
  p_secret_ciphertext text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active integer;
  v_total integer;
  v_row public.polaris_sync_webhooks;
begin
  perform pg_advisory_xact_lock(hashtext('polaris_sync_wh:' || p_tenant_id));

  if not exists (select 1 from public.polaris_tenants where tenant_id = p_tenant_id and status = 'active') then
    return jsonb_build_object('result', 'tenant_not_provisioned');
  end if;

  select count(*) into v_total from public.polaris_sync_webhooks
    where tenant_id = p_tenant_id and deleted_at is null;
  if v_total >= 20 then
    return jsonb_build_object('result', 'limit_total');
  end if;

  select count(*) into v_active from public.polaris_sync_webhooks
    where tenant_id = p_tenant_id and deleted_at is null and status = 'active';
  if v_active >= 5 then
    return jsonb_build_object('result', 'limit_active');
  end if;

  insert into public.polaris_sync_webhooks
    (id, tenant_id, url, description, events, pinned_schema_version, secret_ciphertext)
  values
    (p_id, p_tenant_id, p_url, p_description, coalesce(p_events, array['schema.changed']::text[]),
     p_pinned_schema_version, p_secret_ciphertext)
  returning * into v_row;

  return jsonb_build_object('result', 'created', 'webhook', to_jsonb(v_row) - 'secret_ciphertext'
    - 'previous_secret_ciphertext');
end;
$$;

-- Atomic status change (e.g. paused -> active) respecting the active cap. Tenant-scoped.
create or replace function public.polaris_sync_set_webhook_status(
  p_id uuid,
  p_tenant_id text,
  p_status text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active integer;
  v_current text;
begin
  if p_status not in ('active', 'paused') then
    return jsonb_build_object('result', 'invalid_status');
  end if;

  perform pg_advisory_xact_lock(hashtext('polaris_sync_wh:' || p_tenant_id));

  select status into v_current from public.polaris_sync_webhooks
    where id = p_id and tenant_id = p_tenant_id and deleted_at is null
    for update;
  if v_current is null then
    return jsonb_build_object('result', 'not_found');
  end if;

  if p_status = 'active' and v_current <> 'active' then
    select count(*) into v_active from public.polaris_sync_webhooks
      where tenant_id = p_tenant_id and deleted_at is null and status = 'active';
    if v_active >= 5 then
      return jsonb_build_object('result', 'limit_active');
    end if;
  end if;

  update public.polaris_sync_webhooks
    set status = p_status,
        disabled_reason = case when p_status = 'active' then null else disabled_reason end,
        consecutive_failures = case when p_status = 'active' then 0 else consecutive_failures end,
        updated_at = now()
    where id = p_id and tenant_id = p_tenant_id;

  return jsonb_build_object('result', 'updated');
end;
$$;

-- Serialized, idempotent release recording.
create or replace function public.polaris_sync_record_release(
  p_schema_version text,
  p_openapi_sha256 text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_latest public.polaris_sync_schema_releases;
  v_inserted public.polaris_sync_schema_releases;
  v_breaking boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('polaris_sync_release'));

  select * into v_latest from public.polaris_sync_schema_releases order by seq desc limit 1;

  if v_latest.seq is not null
     and v_latest.schema_version = p_schema_version
     and v_latest.openapi_sha256 <> p_openapi_sha256 then
    v_breaking := true;
  end if;

  insert into public.polaris_sync_schema_releases
    (schema_version, openapi_sha256, previous_schema_version, breaking)
  values
    (p_schema_version, p_openapi_sha256, v_latest.schema_version, v_breaking)
  on conflict (schema_version, openapi_sha256) do nothing
  returning * into v_inserted;

  if v_inserted.seq is null then
    return jsonb_build_object('result', 'unchanged');
  end if;
  return jsonb_build_object('result', 'recorded', 'release', to_jsonb(v_inserted));
end;
$$;

-- Atomic claim of due deliveries with a lease.
create or replace function public.polaris_sync_claim_deliveries(
  p_limit integer,
  p_lease_seconds integer
) returns setof public.polaris_sync_deliveries
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select d.id
    from public.polaris_sync_deliveries d
    where d.status in ('pending', 'retrying')
      and d.next_retry_at <= now()
      and (d.claimed_until is null or d.claimed_until < now())
    order by d.next_retry_at asc, d.created_at asc
    limit greatest(1, least(coalesce(p_limit, 50), 50))
    for update skip locked
  )
  update public.polaris_sync_deliveries d
    set claimed_until = now() + make_interval(secs => greatest(30, least(coalesce(p_lease_seconds, 90), 300))),
        claim_token = gen_random_uuid(),
        updated_at = now()
  from due
  where d.id = due.id
  returning d.*;
end;
$$;

revoke all on function public.polaris_sync_create_webhook(uuid, text, text, text, text[], text, text) from public, anon, authenticated;
revoke all on function public.polaris_sync_set_webhook_status(uuid, text, text) from public, anon, authenticated;
revoke all on function public.polaris_sync_record_release(text, text) from public, anon, authenticated;
revoke all on function public.polaris_sync_claim_deliveries(integer, integer) from public, anon, authenticated;

grant execute on function public.polaris_sync_create_webhook(uuid, text, text, text, text[], text, text) to service_role;
grant execute on function public.polaris_sync_set_webhook_status(uuid, text, text) to service_role;
grant execute on function public.polaris_sync_record_release(text, text) to service_role;
grant execute on function public.polaris_sync_claim_deliveries(integer, integer) to service_role;

alter table public.polaris_sync_webhooks enable row level security;
alter table public.polaris_sync_schema_releases enable row level security;
alter table public.polaris_sync_deliveries enable row level security;

do $$
declare
  t text;
  r record;
begin
  foreach t in array array[
    'polaris_sync_webhooks',
    'polaris_sync_schema_releases',
    'polaris_sync_deliveries'
  ]
  loop
    for r in
      select policyname
      from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy if exists %I on public.%I', r.policyname, t);
    end loop;
  end loop;
end $$;

revoke all on table public.polaris_sync_webhooks from public, anon, authenticated;
revoke all on table public.polaris_sync_schema_releases from public, anon, authenticated;
revoke all on table public.polaris_sync_deliveries from public, anon, authenticated;

commit;
