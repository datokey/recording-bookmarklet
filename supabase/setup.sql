-- ============================================================
-- Source: supabase/migrations/20261231000001_initial_schema.sql
-- ============================================================
-- Ticket Prep: Initial database schema for Zendesk Case Recorder & Management
-- Timezone convention for daily productivity statistics: Asia/Jakarta (WIB, UTC+7)

create extension if not exists pgcrypto;

create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  privy_id text not null check (length(btrim(privy_id)) > 0),
  merchant_name text not null check (length(btrim(merchant_name)) > 0),
  case_title text not null check (length(btrim(case_title)) > 0),
  case_details text not null default '',
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  recording_status text not null default 'pending' check (recording_status in ('pending', 'recorded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  recorded_at timestamptz null,
  deleted_at timestamptz null,
  constraint cases_recording_timestamp_check check (
    (recording_status = 'pending' and recorded_at is null)
    or (recording_status = 'recorded' and recorded_at is not null)
  ),
  constraint cases_payload_app_check check (
    payload->>'app' = 'ticket-prep'
    and jsonb_typeof(payload->'fields') = 'object'
    and (payload->>'schemaVersion') in ('2', '3')
  )
);

comment on table public.cases is 'Individual Ticket Prep cases with full JSONB payload and Zendesk recording status.';
comment on column public.cases.payload is 'Full Ticket Prep JSON payload (schemaVersion 3, legacy 2 compatible).';
comment on column public.cases.recording_status is 'Explicit Zendesk recording status: pending or recorded. Never auto-set on payload copy.';
comment on column public.cases.recorded_at is 'Timestamp when agent explicitly marked the case as recorded in Zendesk. Cleared when reverted to pending.';
comment on column public.cases.deleted_at is 'Soft-deletion timestamp. Rows with deleted_at IS NOT NULL are excluded from active lists and statistics.';

-- Indexes for fast filtering, sorting, pagination, and Asia/Jakarta daily statistics
create index if not exists idx_cases_owner_active_created
  on public.cases (user_id, created_at desc)
  where deleted_at is null;

create index if not exists idx_cases_owner_active_status
  on public.cases (user_id, recording_status)
  where deleted_at is null;

create index if not exists idx_cases_owner_active_recorded_at
  on public.cases (user_id, recorded_at desc)
  where deleted_at is null and recording_status = 'recorded' and recorded_at is not null;

create index if not exists idx_cases_privy_id
  on public.cases (user_id, lower(privy_id))
  where deleted_at is null;

create index if not exists idx_cases_merchant_name
  on public.cases (user_id, lower(merchant_name))
  where deleted_at is null;

create index if not exists idx_cases_case_title
  on public.cases (user_id, lower(case_title))
  where deleted_at is null;

-- Optional helper view for Asia/Jakarta daily recorded statistics (respects caller RLS via security_invoker)
create or replace view public.daily_recorded_statistics
with (security_invoker = true) as
select
  user_id,
  (recorded_at at time zone 'Asia/Jakarta')::date as recorded_date_jakarta,
  count(*)::bigint as recorded_count
from public.cases
where deleted_at is null
  and recording_status = 'recorded'
  and recorded_at is not null
group by user_id, (recorded_at at time zone 'Asia/Jakarta')::date;

comment on view public.daily_recorded_statistics is 'Daily recorded ticket counts grouped by Asia/Jakarta date using recorded_at.';


-- ============================================================
-- Source: supabase/migrations/20261231000002_rls_policies.sql
-- ============================================================
-- Ticket Prep: Row Level Security (RLS) policies for public.cases
-- Ownership model: strict per-user isolation (each authenticated user manages only their own cases).
-- To support a shared team workspace in the future, introduce a workspace_members table
-- and update these policies explicitly rather than loosening them to public access.

alter table public.cases enable row level security;
alter table public.cases force row level security;

-- Drop existing policies safely for idempotent re-runs
drop policy if exists "cases_select_own" on public.cases;
drop policy if exists "cases_insert_own" on public.cases;
drop policy if exists "cases_update_own" on public.cases;
drop policy if exists "cases_delete_own" on public.cases;

-- Read only active or soft-deleted records owned by the authenticated user
-- (Client queries filter deleted_at IS NULL for active lists and statistics.)
create policy "cases_select_own"
  on public.cases
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Insert only records owned by the authenticated user
create policy "cases_insert_own"
  on public.cases
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Update only records owned by the authenticated user, and prevent changing ownership
create policy "cases_update_own"
  on public.cases
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Hard delete policy (app prefers soft delete via updated deleted_at, but direct delete stays owner-scoped)
create policy "cases_delete_own"
  on public.cases
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Explicit deny for anonymous role (defense in depth)
revoke all on public.cases from anon;
revoke all on public.daily_recorded_statistics from anon;

grant select, insert, update, delete on public.cases to authenticated;
grant select on public.daily_recorded_statistics to authenticated;


-- ============================================================
-- Source: supabase/migrations/20261231000003_updated_at_trigger.sql
-- ============================================================
-- Ticket Prep: Triggers for automatic updated_at and recording_status/recorded_at consistency

create or replace function public.handle_cases_before_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.updated_at := now();
    if new.user_id is null then
      new.user_id := auth.uid();
    end if;
    if new.recording_status = 'recorded' then
      new.recorded_at := coalesce(new.recorded_at, now());
    else
      new.recorded_at := null;
    end if;
  elsif tg_op = 'UPDATE' then
    -- Preserve immutable identifiers and original owner
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    new.updated_at := now();

    -- Maintain recorded_at strictly based on recording_status transitions
    if new.recording_status = 'recorded' then
      if old.recording_status <> 'recorded' or new.recorded_at is null then
        new.recorded_at := coalesce(new.recorded_at, now());
      end if;
    else
      -- Reverted to pending: always clear recorded_at
      new.recorded_at := null;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_cases_before_write on public.cases;

create trigger trg_cases_before_write
  before insert or update on public.cases
  for each row
  execute function public.handle_cases_before_write();


-- ============================================================
-- Source: supabase/migrations/20261231000004_auth_sessions.sql
-- ============================================================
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


-- Muat ulang schema cache PostgREST agar tabel langsung terdeteksi API.
notify pgrst, 'reload schema';


-- ============================================================
-- Source: supabase/migrations/20270101000001_backfill_case_privy_id.sql
-- ============================================================
-- Ticket Prep: Backfill privy_id untuk case lama yang masih berisi '-'.
-- Urutan prioritas: NIK/Passport/Ref, PrivyID, Email, Nomor HP.

update public.cases
set privy_id = coalesce(
  nullif(nullif(btrim(payload->'fields'->>'nik'), ''), '-'),
  nullif(nullif(btrim(payload->'fields'->>'privyId'), ''), '-'),
  nullif(nullif(btrim(payload->'fields'->>'email'), ''), '-'),
  nullif(nullif(btrim(payload->'fields'->>'phone'), ''), '-'),
  '-'
)
where btrim(privy_id) in ('', '-')
  and coalesce(
    nullif(nullif(btrim(payload->'fields'->>'nik'), ''), '-'),
    nullif(nullif(btrim(payload->'fields'->>'privyId'), ''), '-'),
    nullif(nullif(btrim(payload->'fields'->>'email'), ''), '-'),
    nullif(nullif(btrim(payload->'fields'->>'phone'), ''), '-')
  ) is not null;


-- ============================================================
-- Source: supabase/migrations/20270101000002_case_last_copied.sql
-- ============================================================
-- Ticket Prep: Simpan waktu terakhir payload case disalin untuk penanda "Terakhir disalin".
-- Case terakhir tercopy = baris aktif milik user dengan last_copied_at paling baru.

alter table public.cases
  add column if not exists last_copied_at timestamptz null;

comment on column public.cases.last_copied_at is 'Timestamp terakhir payload case disalin. Case terakhir tercopy = baris aktif milik user dengan nilai paling baru.';

create index if not exists idx_cases_owner_active_last_copied
  on public.cases (user_id, last_copied_at desc)
  where deleted_at is null and last_copied_at is not null;

notify pgrst, 'reload schema';


-- ============================================================
-- Source: supabase/migrations/20270102000001_user_profiles.sql
-- ============================================================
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
