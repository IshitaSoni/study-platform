-- Streak rules: the day a video counts for, and read-only streak_days.
--
-- 1. progress.completed_on: the calendar date, in the student's timezone, of completed_at.
--    Set only by the database, so a date sent by a student is ignored. Un-marking a video
--    keeps the date (it counts only while completed_at is set), so marking it again restores
--    the first day, not today. The database owner and the service role may set it by hand.
-- 2. Rest days and freezes are worked out from history (src/features/streaks/streaks.ts),
--    never stored, so students may only read streak_days.

alter table public.progress add column completed_on date;

-- A moment's calendar date for a student. Only real zone names count: Postgres also accepts
-- strings such as 'X+150', which would move a date by days. Anything else means UTC.
create function private.local_date(moment timestamptz, student uuid)
returns date language plpgsql stable security invoker set search_path = ''
as $$
declare tz text;
begin
  select p.timezone into tz from public.profiles p where p.id = student;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  return (moment at time zone tz)::date;
end;
$$;
revoke execute on function private.local_date(timestamptz, uuid) from public, anon;
grant execute on function private.local_date(timestamptz, uuid) to authenticated;

-- A separate trigger, named to run after progress_guard, which sets completed_at.
create function private.progress_stamp_day()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.completed_on := case when tg_op = 'UPDATE' then old.completed_on end;
  end if;
  if new.completed_at is not null and new.completed_on is null then
    new.completed_on := private.local_date(new.completed_at, new.user_id);
  end if;
  return new;
end;
$$;
revoke execute on function private.progress_stamp_day() from public, anon, authenticated;
create trigger progress_stamp_day before insert or update on public.progress
  for each row execute function private.progress_stamp_day();

update public.progress set completed_on = private.local_date(completed_at, user_id)
  where completed_at is not null;

-- Rest and freeze days are worked out from history, never stored, so students only read here.
drop policy "streak_days_own" on public.streak_days;
create policy "streak_days_select_own" on public.streak_days
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.streak_days from anon, authenticated;
