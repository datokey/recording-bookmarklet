-- Ticket Prep: Server-side authentication sessions
-- Cookie browser hanya berisi token acak; database menyimpan hash token + token Supabase.
-- Tabel ini hanya diakses backend dengan service role; tidak ada akses anon/authenticated.

create table if not exists public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null default '',
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.auth_sessions is 'Server-side login sessions for Ticket Prep (HttpOnly cookie stores a random token; only its SHA-256 hash is stored here).';

create index if not exists idx_auth_sessions_user
  on public.auth_sessions (user_id);

create index if not exists idx_auth_sessions_expires
  on public.auth_sessions (expires_at);

alter table public.auth_sessions enable row level security;
alter table public.auth_sessions force row level security;

-- Tidak ada policy: anon/authenticated tidak boleh membaca atau menulis langsung.
revoke all on public.auth_sessions from anon;
revoke all on public.auth_sessions from authenticated;
