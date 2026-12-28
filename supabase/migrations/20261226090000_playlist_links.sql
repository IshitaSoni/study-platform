-- Step 9: plans from a pasted playlist link.
--
-- 1. plans.source: where the plan's playlist came from, 'search' or 'link'. Set when the plan
--    is created; students cannot change it afterwards (PL003, added to plan_columns_lock).
-- 2. Usage kind playlist_link: one per playlist check that actually calls the YouTube API (the
--    app counts it just before the first call; a link that fails the format check, a Mix, Liked
--    or Watch later list, or a playlist already in the server's cache, is not counted).
--    10 per student a day (YT003) and 50 a day for everyone (YT004), UTC days like the other
--    caps, so one student cannot use up the shared budget.
-- 3. private.daily_plan_stats: one row per UTC day with counts only (no subject, no user id,
--    no email): playlist searches, link checks, plans started from search and from a link.
--    Written only inside consume_usage and by a trigger on new plans; students have no access.
--    Rows older than 400 days are deleted. Read it in the SQL editor (docs/decisions.md).
-- Error codes: YT003 daily link limit, YT004 link checks paused for everyone, 22023 unknown kind.

-- 1. Source of a plan ------------------------------------------------------------
alter table public.plans
  add column source text not null default 'search' check (source in ('search', 'link'));

create or replace function private.plan_columns_lock()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'A plan cannot be moved to another student.' using errcode = 'PL003';
  end if;
  if new.start_date is distinct from old.start_date
     or new.created_at is distinct from old.created_at then
    raise exception 'A plan''s dates cannot be changed.' using errcode = 'PL003';
  end if;
  if new.duration_days is distinct from old.duration_days and not (
    old.status = 'paused' and new.status = 'active'
    and new.duration_days > old.duration_days
  ) then
    raise exception 'A plan''s length can only grow when it is resumed.' using errcode = 'PL003';
  end if;
  if new.source is distinct from old.source then
    raise exception 'Where a plan came from cannot be changed.' using errcode = 'PL003';
  end if;
  return new;
end;
$$;

-- 2. Settings ----------------------------------------------------------------------
create function private.playlist_links_per_student_per_day() returns integer
  language sql immutable set search_path = '' as $$ select 10 $$;
create function private.playlist_links_per_day_all_students() returns integer
  language sql immutable set search_path = '' as $$ select 50 $$;
revoke execute on function private.playlist_links_per_student_per_day() from public, anon, authenticated;
revoke execute on function private.playlist_links_per_day_all_students() from public, anon, authenticated;

alter table private.usage_events drop constraint usage_events_kind_check;
alter table private.usage_events add constraint usage_events_kind_check
  check (kind in ('ai_call', 'plan_search', 'youtube_search', 'playlist_link'));

-- 3. Anonymous daily counts ----------------------------------------------------------
create table private.daily_plan_stats (
  day date primary key,
  searches integer not null default 0,           -- "suggest playlists" requests (plan_search)
  link_checks integer not null default 0,        -- playlist_link uses
  plans_from_search integer not null default 0,
  plans_from_link integer not null default 0
);
alter table private.daily_plan_stats enable row level security; -- no policies: no student access
revoke all on private.daily_plan_stats from public, anon, authenticated;

create function private.bump_daily_plan_stat(p_stat text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  if p_stat not in ('searches', 'link_checks', 'plans_from_search', 'plans_from_link') then
    raise exception 'Unknown statistic.' using errcode = '22023';
  end if;
  insert into private.daily_plan_stats as s (day, searches, link_checks, plans_from_search, plans_from_link)
  values (today,
          (p_stat = 'searches')::integer,
          (p_stat = 'link_checks')::integer,
          (p_stat = 'plans_from_search')::integer,
          (p_stat = 'plans_from_link')::integer)
  on conflict (day) do update set
    searches = s.searches + excluded.searches,
    link_checks = s.link_checks + excluded.link_checks,
    plans_from_search = s.plans_from_search + excluded.plans_from_search,
    plans_from_link = s.plans_from_link + excluded.plans_from_link;
  delete from private.daily_plan_stats where day < today - 400;
end;
$$;
revoke execute on function private.bump_daily_plan_stat(text) from public, anon, authenticated;

create function private.count_new_plan()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.bump_daily_plan_stat(
    case when new.source = 'link' then 'plans_from_link' else 'plans_from_search' end);
  return null;
end;
$$;
revoke execute on function private.count_new_plan() from public, anon, authenticated;
-- After insert, so a plan refused by a rule (one active plan, new-plan limit) is not counted;
-- the count rolls back with a failed insert.
create trigger plans_count_new after insert on public.plans
  for each row execute function private.count_new_plan();

-- 4. consume_usage with the new kind (unchanged otherwise) -----------------------------
create or replace function public.consume_usage(p_kind text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  student uuid := (select auth.uid());
  day_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  used bigint;
begin
  if student is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('usage:' || p_kind));
  if p_kind = 'ai_call' then
    if private.usage_count('ai_call', month_start) >= private.ai_calls_per_month_all_students() then
      raise exception 'Monthly AI limit for all students reached.' using errcode = 'AI003';
    elsif private.usage_count('ai_call', day_start) >= private.ai_calls_per_day_all_students() then
      raise exception 'Daily AI limit for all students reached.' using errcode = 'AI002';
    elsif private.usage_count('ai_call', day_start, student) >= private.ai_calls_per_student_per_day() then
      raise exception 'Daily AI limit reached.' using errcode = 'AI001';
    end if;
  elsif p_kind = 'plan_search' then
    if private.usage_count('plan_search', day_start, student) >= private.plan_searches_per_student_per_day() then
      raise exception 'Daily playlist search limit reached.' using errcode = 'YT001';
    end if;
  elsif p_kind = 'youtube_search' then
    if private.usage_count('youtube_search', day_start) >= private.youtube_searches_per_day_all_students() then
      raise exception 'Daily YouTube search limit for all students reached.' using errcode = 'YT002';
    elsif private.usage_count('youtube_search', day_start, student) >= private.youtube_searches_per_student_per_day() then
      raise exception 'Daily playlist search limit reached.' using errcode = 'YT001';
    end if;
  elsif p_kind = 'playlist_link' then
    if private.usage_count('playlist_link', day_start) >= private.playlist_links_per_day_all_students() then
      raise exception 'Daily playlist link limit for all students reached.' using errcode = 'YT004';
    elsif private.usage_count('playlist_link', day_start, student) >= private.playlist_links_per_student_per_day() then
      raise exception 'Daily playlist link limit reached.' using errcode = 'YT003';
    end if;
  else
    raise exception 'Unknown usage kind.' using errcode = '22023';
  end if;
  insert into private.usage_events (kind, user_id) values (p_kind, student) returning id into used;
  if p_kind = 'plan_search' then
    perform private.bump_daily_plan_stat('searches');
  elsif p_kind = 'playlist_link' then
    perform private.bump_daily_plan_stat('link_checks');
  end if;
  delete from private.usage_events where used_at < now() - interval '40 days';
  return used;
end;
$$;

-- 5. usage_status gains playlist_links_left (a new column, so drop and recreate) -------
drop function public.usage_status();
create function public.usage_status()
returns table (ai_paused text, ai_resumes_on date, ai_calls_left integer, plan_searches_left integer,
               youtube_search_paused boolean, playlist_links_left integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  student uuid := (select auth.uid());
  today date := (now() at time zone 'UTC')::date;
  day_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  month_start timestamptz := date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
  month_left integer := private.ai_calls_per_month_all_students() - private.usage_count('ai_call', month_start);
  day_left integer := private.ai_calls_per_day_all_students() - private.usage_count('ai_call', day_start);
  mine_left integer := private.ai_calls_per_student_per_day() - private.usage_count('ai_call', day_start, student);
begin
  if student is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  return query select
    case when month_left <= 0 then 'month' when day_left <= 0 then 'day' end,
    case when month_left <= 0 then (date_trunc('month', today) + interval '1 month')::date
         when day_left <= 0 then today + 1 end,
    greatest(least(month_left, day_left, mine_left), 0),
    greatest(private.plan_searches_per_student_per_day() - private.usage_count('plan_search', day_start, student), 0),
    private.usage_count('youtube_search', day_start) >= private.youtube_searches_per_day_all_students(),
    greatest(least(
      private.playlist_links_per_student_per_day() - private.usage_count('playlist_link', day_start, student),
      private.playlist_links_per_day_all_students() - private.usage_count('playlist_link', day_start)), 0);
end;
$$;
revoke execute on function public.usage_status() from public, anon;
grant execute on function public.usage_status() to authenticated;
