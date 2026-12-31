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
