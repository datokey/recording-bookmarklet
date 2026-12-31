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
