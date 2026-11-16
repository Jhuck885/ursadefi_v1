-- 0013_profile_contact_name.sql: contact person for the business profile (sign-up). Idempotent.
-- Written only via the wallet-scoped server routes (PUT /api/data/profile, POST /api/signup;
-- service role). Nullable: existing profiles keep working. The app saves the other fields and
-- skips contact_name if this column is missing.

begin;

alter table public.profiles add column if not exists contact_name text;

alter table public.profiles drop constraint if exists profiles_contact_name_len;
alter table public.profiles add constraint profiles_contact_name_len
  check (contact_name is null or char_length(contact_name) <= 200);

-- Keep the 0003 lock.
alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;

commit;

-- Verify (read-only):
--   V1 expect 1 row: contact_name | text | YES
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles' and column_name = 'contact_name';
--   V2 expect 1 row: select conname from pg_constraint
--    where conrelid = 'public.profiles'::regclass and conname = 'profiles_contact_name_len';
