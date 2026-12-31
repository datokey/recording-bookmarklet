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
