-- 0007_profile_avatar.sql: per-wallet preset avatar (bear mark colours). Idempotent.
-- Written only via the wallet-scoped PUT /api/data/profile (server, service role); the ids
-- must match src/lib/avatars.ts. NULL = default bear. The app falls back to the default
-- if this column is missing.

begin;

alter table public.profiles add column if not exists avatar text;

alter table public.profiles drop constraint if exists profiles_avatar_check;
alter table public.profiles add constraint profiles_avatar_check
  check (avatar is null or avatar in ('bear', 'bear-blue', 'bear-green', 'bear-gold', 'bear-rose', 'bear-violet'));

-- Keep the 0003 lock.
alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;

commit;

-- Verify (read-only):
--   V1 expect 1 row: avatar | text | YES
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles' and column_name = 'avatar';
--   V2 expect 1 row with the CHECK definition:
--   select conname, pg_get_constraintdef(oid) from pg_constraint
--    where conrelid = 'public.profiles'::regclass and conname = 'profiles_avatar_check';
--   V3 expect 0: select count(*) from public.profiles
--    where avatar is not null and avatar not in ('bear','bear-blue','bear-green','bear-gold','bear-rose','bear-violet');
