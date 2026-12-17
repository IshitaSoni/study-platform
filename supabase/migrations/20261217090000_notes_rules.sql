-- Notes rules for the learning hub.
--
-- For students (the 'authenticated' and 'anon' roles), a note may only be written or
-- changed when:
--   - the plan is active             PL005  (paused and finished plans keep their notes
--                                            read-only)
--   - the video belongs to the plan  PL006  (one of the plan's sections lists it)
-- and a note cannot be moved to another video, plan or student (PL003).
-- Reading is never limited, so notes stay readable and exportable in every status.
-- Deleting stays allowed in every status: students may always delete their own data.
--
-- Size: a note's content is at most 200,000 bytes as text (notes_content_size). The app
-- allows 100,000 bytes of JSON; the database limit is higher because Postgres formats
-- jsonb with extra spaces.
--
-- Row-level security does not change: notes_own already limits every read and write to
-- the student's own notes on their own plans. The database owner and the service role are
-- not limited, so data can still be fixed by hand. The function runs as the caller
-- (security invoker): it only reads the student's own plan and sections.

alter table public.notes
  add constraint notes_content_size check (octet_length(content::text) <= 200000);

create function private.notes_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  plan_status public.plan_status;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'UPDATE' and (new.plan_id, new.video_id, new.user_id)
     is distinct from (old.plan_id, old.video_id, old.user_id) then
    raise exception 'A note cannot be moved to another video or plan.' using errcode = 'PL003';
  end if;

  select p.status into plan_status from public.plans p where p.id = new.plan_id;
  if plan_status is distinct from 'active' then
    raise exception 'Notes can only be written on an active plan.' using errcode = 'PL005';
  end if;

  if not exists (
    select 1
    from public.sections s
    join public.section_videos sv on sv.section_id = s.id
    where s.plan_id = new.plan_id and sv.video_id = new.video_id
  ) then
    raise exception 'This video is not part of the plan.' using errcode = 'PL006';
  end if;

  return new;
end;
$$;

revoke execute on function private.notes_guard() from public, anon, authenticated;

create trigger notes_guard
  before insert or update on public.notes
  for each row execute function private.notes_guard();
