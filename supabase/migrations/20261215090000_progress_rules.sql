-- Progress rules for the learning hub.
--
-- 1. position_seconds: where the student stopped in a video, so the hub can resume there.
--    watched_seconds is left as it is (unused so far); it is kept for a later "how much of
--    the video was watched" rule.
--
-- 2. For students (the 'authenticated' and 'anon' roles), progress may only be written,
--    changed or deleted when:
--      - the plan is active             PL005  (paused and finished plans are frozen)
--      - the video belongs to the plan  PL006  (one of the plan's sections lists it)
--    Reads are not limited: a student's own progress stays readable in every status.
--
-- 3. completed_at is set by the database, not by the caller: marking a video done stores
--    now(), and marking it done again keeps the first time. So a student cannot backdate a
--    completion (the streak calendar will read these days), and a second "mark done" changes
--    nothing. Clearing it (null) is allowed while the plan is active.
--
-- Duplicates were already impossible: the primary key is (user_id, video_id, plan_id), and
-- the app writes with an upsert on that key.
--
-- Row-level security does not change: the existing progress_own policy already limits every
-- read and write to the student's own rows on their own plans.
--
-- The database owner and the service role are not limited, so data can still be fixed by
-- hand. The function runs as the caller (security invoker): it only reads the student's own
-- plan and sections, which the student can already read.

alter table public.progress
  add column position_seconds integer not null default 0 check (position_seconds >= 0);

create function private.progress_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  row_plan uuid := coalesce(new.plan_id, old.plan_id);
  row_video uuid := coalesce(new.video_id, old.video_id);
  plan_status public.plan_status;
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;

  select p.status into plan_status from public.plans p where p.id = row_plan;
  if plan_status is distinct from 'active' then
    raise exception 'Progress can only be recorded on an active plan.' using errcode = 'PL005';
  end if;

  if not exists (
    select 1
    from public.sections s
    join public.section_videos sv on sv.section_id = s.id
    where s.plan_id = row_plan and sv.video_id = row_video
  ) then
    raise exception 'This video is not part of the plan.' using errcode = 'PL006';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'UPDATE' and (new.plan_id, new.video_id, new.user_id)
     is distinct from (old.plan_id, old.video_id, old.user_id) then
    raise exception 'Progress cannot be moved to another video or plan.' using errcode = 'PL003';
  end if;

  if new.completed_at is not null then
    new.completed_at := case
      when tg_op = 'UPDATE' and old.completed_at is not null then old.completed_at
      else now()
    end;
  end if;
  return new;
end;
$$;

revoke execute on function private.progress_guard() from public, anon, authenticated;

create trigger progress_guard
  before insert or update or delete on public.progress
  for each row execute function private.progress_guard();
