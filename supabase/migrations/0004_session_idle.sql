-- 0004_session_idle.sql: R2 idle timeout (30 min) for server sessions.
-- Safe to apply BEFORE or AFTER the PR deploys: the app falls back to absolute expiry only
-- while this column is missing. Apply it to turn the idle timeout on. Idempotent.

alter table public.auth_sessions add column if not exists last_seen_at timestamptz;
update public.auth_sessions set last_seen_at = coalesce(last_seen_at, created_at) where last_seen_at is null;
alter table public.auth_sessions alter column last_seen_at set default now();

-- Keep the 0001/0003 lock.
alter table public.auth_sessions enable row level security;
revoke all on table public.auth_sessions from public, anon, authenticated;

-- Verify (read-only): expect 1 row, data_type 'timestamp with time zone', default now()
--   select column_name, data_type, column_default from information_schema.columns
--   where table_schema='public' and table_name='auth_sessions' and column_name='last_seen_at';

-- ROLLBACK (commented):
-- alter table public.auth_sessions drop column if exists last_seen_at;
