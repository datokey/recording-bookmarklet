-- Ticket Prep: Profil pengguna, role superadmin, status aktif, dan audit aksi admin.
-- Tabel ini hanya diakses backend dengan service role; tidak ada akses anon/authenticated.

create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  role text not null default 'member' check (role in ('superadmin', 'member')),
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  created_by uuid null references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.user_profiles is 'Profil pengguna Ticket Prep: role, status aktif, dan flag wajib ganti password.';
comment on column public.user_profiles.role is 'superadmin (mengelola akun anggota) atau member.';
comment on column public.user_profiles.is_active is 'false berarti akun dinonaktifkan superadmin dan tidak dapat login.';
comment on column public.user_profiles.must_change_password is 'true berarti pengguna wajib mengganti password sementara sebelum memakai aplikasi.';

create index if not exists idx_user_profiles_email_lower
  on public.user_profiles (lower(email));

create index if not exists idx_user_profiles_role
  on public.user_profiles (role);

alter table public.user_profiles enable row level security;
alter table public.user_profiles force row level security;

revoke all on public.user_profiles from anon;
revoke all on public.user_profiles from authenticated;

-- Sinkronisasi profil otomatis saat user dibuat/diubah di auth.users.
create or replace function public.handle_user_profile_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.user_profiles (user_id, email)
    values (new.id, coalesce(new.email, ''))
    on conflict (user_id) do update
      set email = excluded.email,
          updated_at = now();
  elsif tg_op = 'UPDATE' then
    update public.user_profiles
      set email = coalesce(new.email, ''),
          updated_at = now()
      where user_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.handle_user_profile_sync() from public;

drop trigger if exists trg_auth_users_profile_sync on auth.users;

create trigger trg_auth_users_profile_sync
  after insert or update of email on auth.users
  for each row
  execute function public.handle_user_profile_sync();

create or replace function public.set_user_profiles_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_profiles_updated_at on public.user_profiles;

create trigger trg_user_profiles_updated_at
  before update on public.user_profiles
  for each row
  execute function public.set_user_profiles_updated_at();

-- Backfill akun yang sudah ada sebagai member aktif.
insert into public.user_profiles (user_id, email)
select id, coalesce(email, '')
from auth.users
on conflict (user_id) do update
  set email = excluded.email;

-- Audit aksi superadmin; hanya backend yang membaca/menulis.
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid null references auth.users (id) on delete set null,
  actor_email text not null default '',
  action text not null,
  target_user_id uuid null references auth.users (id) on delete set null,
  target_email text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.admin_audit_log is 'Catatan aksi superadmin terhadap akun anggota.';

create index if not exists idx_admin_audit_created_at
  on public.admin_audit_log (created_at desc);

create index if not exists idx_admin_audit_target
  on public.admin_audit_log (target_user_id);

alter table public.admin_audit_log enable row level security;
alter table public.admin_audit_log force row level security;

revoke all on public.admin_audit_log from anon;
revoke all on public.admin_audit_log from authenticated;

notify pgrst, 'reload schema';
