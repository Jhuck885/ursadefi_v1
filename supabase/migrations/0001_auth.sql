-- Server-session + rate-limit foundation. Accessed only with the server secret key.
-- RLS enabled with NO policies for anon/authenticated: those roles get no access.

create table if not exists public.auth_sessions (
  sid         uuid primary key,
  wallet      text not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index if not exists auth_sessions_wallet_idx on public.auth_sessions (wallet);
create index if not exists auth_sessions_expires_idx on public.auth_sessions (expires_at);

create table if not exists public.auth_attempts (
  id          bigint generated always as identity primary key,
  key         text not null,
  created_at  timestamptz not null default now()
);
create index if not exists auth_attempts_key_created_idx on public.auth_attempts (key, created_at desc);

-- Single-use Xaman sign-in payloads: a uuid can mint at most one session (replay guard).
create table if not exists public.used_signin_uuids (
  uuid        uuid primary key,
  used_at     timestamptz not null default now()
);

alter table public.auth_sessions enable row level security;
alter table public.auth_attempts enable row level security;
alter table public.used_signin_uuids enable row level security;

revoke all on public.auth_sessions from anon, authenticated;
revoke all on public.auth_attempts from anon, authenticated;
revoke all on public.used_signin_uuids from anon, authenticated;
