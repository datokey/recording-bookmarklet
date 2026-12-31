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
