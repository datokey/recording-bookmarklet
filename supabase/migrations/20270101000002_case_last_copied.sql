-- Ticket Prep: Simpan waktu terakhir payload case disalin untuk penanda "Terakhir disalin".
-- Case terakhir tercopy = baris aktif milik user dengan last_copied_at paling baru.

alter table public.cases
  add column if not exists last_copied_at timestamptz null;

comment on column public.cases.last_copied_at is 'Timestamp terakhir payload case disalin. Case terakhir tercopy = baris aktif milik user dengan nilai paling baru.';

create index if not exists idx_cases_owner_active_last_copied
  on public.cases (user_id, last_copied_at desc)
  where deleted_at is null and last_copied_at is not null;

notify pgrst, 'reload schema';
