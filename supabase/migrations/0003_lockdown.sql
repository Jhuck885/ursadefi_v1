-- 0003_lockdown.sql: server-only database access (security work order rev2 D1, PR B).
--
-- APPLY ONLY AFTER the PR that removes browser data calls is merged AND Production is READY.
-- Before that, the live site still reads/writes these tables from the browser with the anon
-- key, and this file would break invoices, clients and profiles.
--
-- Idempotent: safe to run more than once.
-- Effect: anon and authenticated roles get no access to app tables; only the server
-- (secret key / service_role, which bypasses RLS) can read or write them.
--
-- Per table:
--   invoices          private per wallet. Payer-facing reads go through /api/xaman/pay-invoice
--                     and /api/xaman/verify-payment (server). No public read needed.
--   clients           private per wallet. No public read.
--   profiles          private per wallet. No public read (nft-metadata builds JSON from the
--                     URL and does not query the DB).
--   auth_sessions, auth_attempts, used_signin_uuids
--                     server-only since 0001; re-asserted here.

begin;

-- 1. Fee-paid flag so the platform fee can't be charged twice (read with a fallback by the app,
--    so it is safe for this column to arrive after the deploy).
alter table if exists public.invoices add column if not exists fee_paid_at timestamptz;

-- 1b. Ledger tx hashes recorded by the server after XRPL verification. UNIQUE so one tx can't
--     mark two invoices paid / settle two fees (NULLs are allowed and don't collide).
alter table if exists public.invoices add column if not exists payment_tx_hash text;
alter table if exists public.invoices add column if not exists fee_tx_hash text;
do $$
begin
  if exists (select 1 from public.invoices where payment_tx_hash is not null group by payment_tx_hash having count(*) > 1)
     or exists (select 1 from public.invoices where fee_tx_hash is not null group by fee_tx_hash having count(*) > 1) then
    raise exception '0003: duplicate payment_tx_hash/fee_tx_hash values exist; resolve them before applying (nothing was changed)';
  end if;
end $$;
create unique index if not exists invoices_payment_tx_hash_key on public.invoices (payment_tx_hash);
create unique index if not exists invoices_fee_tx_hash_key on public.invoices (fee_tx_hash);

-- 2. Drop EVERY policy on the three app tables (covers profiles_select_all, profiles_insert_all,
--    profiles_update_all, invoices_all, clients_all and any other allow-all variant).
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and tablename in ('invoices', 'clients', 'profiles')
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- 3. RLS on + revoke from client roles, for app tables and auth tables.
do $$
declare t text;
begin
  foreach t in array array['invoices', 'clients', 'profiles', 'auth_sessions', 'auth_attempts', 'used_signin_uuids']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on table public.%I from public, anon, authenticated', t);
    end if;
  end loop;
end $$;

commit;

-- Verify (read-only):
--   select tablename, policyname from pg_policies where schemaname='public'
--     and tablename in ('invoices','clients','profiles');            -- expect 0 rows
--   select relname, relrowsecurity from pg_class where relname in
--     ('invoices','clients','profiles','auth_sessions','auth_attempts','used_signin_uuids');  -- all true
--   select grantee, table_name, privilege_type from information_schema.role_table_grants
--     where table_schema='public' and grantee in ('anon','authenticated')
--     and table_name in ('invoices','clients','profiles','auth_sessions','auth_attempts','used_signin_uuids');  -- expect 0 rows
--   select grantee, table_name, column_name, privilege_type from information_schema.column_privileges
--     where table_schema='public' and grantee in ('PUBLIC','anon','authenticated')
--     and table_name in ('invoices','clients','profiles','auth_sessions','auth_attempts','used_signin_uuids');  -- expect 0 rows

-- ---------------------------------------------------------------------------
-- ROLLBACK (commented out). Restores client-role table grants only. It deliberately does NOT
-- recreate the old allow-all policies; with RLS on and no policies, anon still sees nothing.
-- Only use this to undo the grant change; reopening data to the browser would need explicit,
-- reviewed policies.
--
-- begin;
-- grant select, insert, update, delete on public.invoices, public.clients, public.profiles
--   to anon, authenticated;
-- -- the new columns are harmless to keep; to remove them:
-- -- drop index if exists public.invoices_payment_tx_hash_key;
-- -- drop index if exists public.invoices_fee_tx_hash_key;
-- -- alter table public.invoices drop column if exists payment_tx_hash, drop column if exists fee_tx_hash, drop column if exists fee_paid_at;
-- commit;
-- ---------------------------------------------------------------------------
