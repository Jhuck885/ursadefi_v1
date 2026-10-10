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
      execute format('revoke all on table public.%I from anon, authenticated', t);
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

-- ---------------------------------------------------------------------------
-- ROLLBACK (commented out). Restores client-role table grants only. It deliberately does NOT
-- recreate the old allow-all policies; with RLS on and no policies, anon still sees nothing.
-- Only use this to undo the grant change; reopening data to the browser would need explicit,
-- reviewed policies.
--
-- begin;
-- grant select, insert, update, delete on public.invoices, public.clients, public.profiles
--   to anon, authenticated;
-- -- fee_paid_at is harmless to keep; to remove it:
-- -- alter table public.invoices drop column if exists fee_paid_at;
-- commit;
-- ---------------------------------------------------------------------------
