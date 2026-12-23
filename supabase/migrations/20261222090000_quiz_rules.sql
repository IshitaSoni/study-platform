-- Quizzes: shared per playlist section, answers kept on the server, graded and dated by the
-- database, 3 quizzes per student per week, and daily AI call caps.
-- Error codes: PL005 plan not active (as for progress and notes); QZ001 section not finished;
-- QZ002 weekly quiz limit; QZ003 answers do not match the quiz; QZ004 quiz or section not part
-- of this plan; QZ005 quiz replaced; QZ006 quiz not opened; QZ007 quiz does not have exactly 5
-- questions; AI001 student's daily AI limit; AI002 daily AI limit for all students; AI003
-- monthly AI limit for all students; YT001 student's daily playlist or YouTube searches; YT002 daily
-- YouTube searches for all students.

-- 0. Settings. Each limit is set in one place; the app reads them through quiz_allowance().
create function private.quizzes_per_week() returns integer language sql immutable set search_path = ''
as $$ select 3 $$;                                    -- free tier: every quiz counts, section-end included
create function private.questions_per_quiz() returns integer language sql immutable set search_path = ''
as $$ select 5 $$;
-- AI and YouTube caps: see docs/ai-budget.md for how these numbers were worked out.
create function private.ai_calls_per_student_per_day() returns integer language sql immutable set search_path = ''
as $$ select 30 $$;
create function private.ai_calls_per_day_all_students() returns integer language sql immutable set search_path = ''
as $$ select 250 $$;
create function private.ai_calls_per_month_all_students() returns integer language sql immutable set search_path = ''
as $$ select 6500 $$;                                 -- about $20 a month at the measured cost per call
create function private.plan_searches_per_student_per_day() returns integer language sql immutable set search_path = ''
as $$ select 10 $$;
create function private.youtube_searches_per_student_per_day() returns integer language sql immutable set search_path = ''
as $$ select 10 $$;                                   -- so one student cannot use up the shared budget
create function private.youtube_searches_per_day_all_students() returns integer language sql immutable set search_path = ''
as $$ select 80 $$;                                   -- 8,000 of YouTube's 10,000 daily units; search.list costs 100

-- 1. Quizzes: several per section (0 = the section-end quiz, 1 to 9 = extra quizzes). A bad one
--    is retired by hand (docs/quizzes.md); its attempts keep pointing at it.
alter table public.quizzes drop constraint quizzes_playlist_id_section_key_key;
alter table public.quizzes
  add column variant integer not null default 0 check (variant between 0 and 9),
  add column generator_version integer not null default 1,
  add column retired_at timestamptz;
create unique index quizzes_live on public.quizzes (playlist_id, section_key, variant)
  where retired_at is null;

alter table public.questions
  add constraint questions_four_options check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) = 4),
  add constraint questions_correct_in_range check (correct_index between 0 and 3);

-- 2. Students read quizzes and questions only for playlists in their own plans, and never the
--    answers or explanations. Only save_quiz (service role) writes them.
drop policy "quizzes_read" on public.quizzes;
create policy "quizzes_read_own_playlists" on public.quizzes
  for select to authenticated
  using (exists (select 1 from public.plans p
                 where p.playlist_id = quizzes.playlist_id and p.user_id = (select auth.uid())));
drop policy "questions_read" on public.questions;
create policy "questions_read_own_playlists" on public.questions
  for select to authenticated
  using (exists (select 1 from public.quizzes q join public.plans p on p.playlist_id = q.playlist_id
                 where q.id = questions.quiz_id and p.user_id = (select auth.uid())));
revoke select on public.questions from anon, authenticated;
grant select (id, quiz_id, source_video_id, timestamp_seconds, question, options, position)
  on public.questions to authenticated;
revoke all on public.quizzes, public.questions from anon;
revoke insert, update, delete, truncate on public.quizzes, public.questions from authenticated;

-- 3. Saving a quiz: one call, so a quiz is saved whole or not at all. Service role only.
--    If another request saved the same quiz first, returns that one.
create function public.save_quiz(p_playlist uuid, p_section_key text, p_variant integer,
                                 p_section_name text, p_model text, p_questions jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  saved uuid;
  item jsonb;
  n integer := 0;
begin
  if jsonb_typeof(p_questions) is distinct from 'array'
     or jsonb_array_length(p_questions) <> private.questions_per_quiz() then
    raise exception 'A quiz needs exactly % questions.', private.questions_per_quiz() using errcode = 'QZ007';
  end if;
  insert into public.quizzes (playlist_id, section_key, variant, section_name, model)
  values (p_playlist, p_section_key, p_variant, p_section_name, p_model)
  on conflict (playlist_id, section_key, variant) where retired_at is null do nothing
  returning id into saved;
  if saved is null then
    select id into saved from public.quizzes
    where playlist_id = p_playlist and section_key = p_section_key and variant = p_variant and retired_at is null;
    return saved;
  end if;
  for item in select * from jsonb_array_elements(p_questions) loop
    if not exists (select 1 from public.videos v
                   where v.id = (item ->> 'source_video_id')::uuid and v.playlist_id = p_playlist) then
      raise exception 'A question refers to a video outside this playlist.' using errcode = 'QZ004';
    end if;
    insert into public.questions (quiz_id, source_video_id, timestamp_seconds, question, options,
                                  correct_index, explanation, position)
    values (saved, (item ->> 'source_video_id')::uuid, (item ->> 'timestamp_seconds')::integer,
            item ->> 'question', item -> 'options', (item ->> 'correct_index')::integer,
            item ->> 'explanation', n);
    n := n + 1;
  end loop;
  return saved;
end;
$$;
revoke execute on function public.save_quiz(uuid, text, integer, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_quiz(uuid, text, integer, text, text, jsonb) to service_role;

-- 4. The quiz key of a plan section: the same formula as sectionKey() in features/quizzes.
create function private.section_key(p_section uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select encode(sha256(convert_to('v1:' || string_agg(v.youtube_video_id, ',' order by sv.position), 'UTF8')), 'hex')
  from public.section_videos sv join public.videos v on v.id = sv.video_id
  where sv.section_id = p_section
$$;
revoke execute on function private.section_key(uuid) from public, anon, authenticated;

-- 5. Attempts: written only by submit_quiz_attempt, which grades and dates them. Students may
--    delete their own (the quiz counter is in quiz_unlocks, so that does not reset it).
alter table public.quiz_attempts
  add column section_id uuid references public.sections (id) on delete set null,
  add column taken_on date,
  add constraint quiz_attempts_score_le_total check (score <= total);
drop policy "quiz_attempts_insert_own" on public.quiz_attempts;
revoke insert, update, truncate on public.quiz_attempts from anon, authenticated;

-- 6. Quizzes opened, for the weekly limit. Written only by unlock_quiz; students can read but
--    not delete them (that would reset the count); removed with the account.
create table public.quiz_unlocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_id uuid not null references public.quizzes (id),
  plan_id uuid references public.plans (id) on delete set null,
  week_start date not null,                 -- Monday of the week opened, student's timezone
  counts boolean not null default true,     -- false for a replacement of a retired quiz
  unlocked_at timestamptz not null default now(),
  primary key (user_id, quiz_id)
);
create index quiz_unlocks_week on public.quiz_unlocks (user_id, week_start) where counts;
alter table public.quiz_unlocks enable row level security;
create policy "quiz_unlocks_select_own" on public.quiz_unlocks
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.quiz_unlocks from anon, authenticated;

-- 7. Shared checks: the caller's active plan, a section of it, a live quiz of exactly 5
--    questions for that section, and every video of the section done.
create function private.quiz_context(p_plan uuid, p_section uuid, p_quiz uuid)
returns public.quizzes language plpgsql stable security definer set search_path = ''
as $$
declare
  plan_row public.plans;
  quiz_row public.quizzes;
begin
  select * into plan_row from public.plans where id = p_plan and user_id = (select auth.uid());
  if plan_row.id is null then
    raise exception 'Plan not found.' using errcode = '42501';
  end if;
  if plan_row.status <> 'active' then
    raise exception 'Quizzes can only be taken on an active plan.' using errcode = 'PL005';
  end if;
  select * into quiz_row from public.quizzes where id = p_quiz;
  if quiz_row.id is null
     or not exists (select 1 from public.sections where id = p_section and plan_id = p_plan)
     or quiz_row.playlist_id is distinct from plan_row.playlist_id
     or quiz_row.section_key is distinct from private.section_key(p_section) then
    raise exception 'This quiz is not part of this plan.' using errcode = 'QZ004';
  end if;
  if quiz_row.retired_at is not null then
    raise exception 'This quiz was replaced.' using errcode = 'QZ005';
  end if;
  if (select count(*) from public.questions where quiz_id = p_quiz) <> private.questions_per_quiz() then
    raise exception 'This quiz is incomplete.' using errcode = 'QZ007';
  end if;
  if exists (
    select 1 from public.section_videos sv
    where sv.section_id = p_section and not exists (
      select 1 from public.progress p
      where p.user_id = plan_row.user_id and p.plan_id = p_plan
        and p.video_id = sv.video_id and p.completed_at is not null)
  ) then
    raise exception 'Finish every video in this section first.' using errcode = 'QZ001';
  end if;
  return quiz_row;
end;
$$;
revoke execute on function private.quiz_context(uuid, uuid, uuid) from public, anon, authenticated;

-- 8. This week's quizzes: limit, used, left, and the Monday the count resets.
create function public.quiz_allowance()
returns table (weekly_limit integer, used integer, remaining integer, resets_on date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  student uuid := (select auth.uid());
  this_week date := date_trunc('week', private.local_date(now(), student))::date;
  n integer;
begin
  if student is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  select count(*) into n from public.quiz_unlocks u
  where u.user_id = student and u.week_start = this_week and u.counts;
  return query select private.quizzes_per_week(), n, greatest(private.quizzes_per_week() - n, 0), this_week + 7;
end;
$$;

-- 9. Opening a quiz: called only once the quiz is saved, so a failed generation costs nothing.
--    Opening the same quiz again is free, and so is the replacement of a retired quiz the
--    student had opened.
create function public.unlock_quiz(p_plan uuid, p_section uuid, p_quiz uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  quiz_row public.quizzes := private.quiz_context(p_plan, p_section, p_quiz);
  student uuid := (select auth.uid());
  this_week date := date_trunc('week', private.local_date(now(), student))::date;
  replacement boolean;
begin
  perform pg_advisory_xact_lock(hashtext('quiz:' || student::text));
  if exists (select 1 from public.quiz_unlocks where user_id = student and quiz_id = p_quiz) then
    return;
  end if;
  replacement := exists (
    select 1 from public.quiz_unlocks u join public.quizzes q on q.id = u.quiz_id
    where u.user_id = student and q.retired_at is not null and q.playlist_id = quiz_row.playlist_id
      and q.section_key = quiz_row.section_key and q.variant = quiz_row.variant);
  if not replacement and (select count(*) from public.quiz_unlocks
      where user_id = student and week_start = this_week and counts) >= private.quizzes_per_week() then
    raise exception 'You have used this week''s % quizzes.', private.quizzes_per_week() using errcode = 'QZ002';
  end if;
  insert into public.quiz_unlocks (user_id, quiz_id, plan_id, week_start, counts)
  values (student, p_quiz, p_plan, this_week, not replacement);
end;
$$;

-- 10. Submitting: the quiz must be opened, answers checked, graded here, dated by the database.
create function public.submit_quiz_attempt(p_plan uuid, p_section uuid, p_quiz uuid, p_answers jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  quiz_row public.quizzes := private.quiz_context(p_plan, p_section, p_quiz);
  student uuid := (select auth.uid());
  question_count integer;
  correct integer;
  attempt uuid;
begin
  if not exists (select 1 from public.quiz_unlocks where user_id = student and quiz_id = p_quiz) then
    raise exception 'Open this quiz first.' using errcode = 'QZ006';
  end if;
  select count(*) into question_count from public.questions where quiz_id = p_quiz;
  -- Exactly one answer, 0 to 3, for each question of this quiz, and nothing else.
  if jsonb_typeof(p_answers) is distinct from 'object'
     or (select count(*) from jsonb_object_keys(p_answers)) <> question_count
     or exists (
       select 1 from jsonb_each(p_answers) a
       where not exists (select 1 from public.questions q where q.quiz_id = p_quiz and q.id::text = a.key)
          or jsonb_typeof(a.value) <> 'number'
          or a.value::text !~ '^[0-3]$'
     ) then
    raise exception 'The answers do not match this quiz.' using errcode = 'QZ003';
  end if;
  select count(*) into correct from public.questions q
    where q.quiz_id = p_quiz and (p_answers ->> q.id::text)::integer = q.correct_index;
  insert into public.quiz_attempts (user_id, quiz_id, plan_id, section_id, kind, answers, score, total, taken_at, taken_on)
  values (student, p_quiz, p_plan, p_section,
          case when quiz_row.variant = 0 then 'section' else 'on_demand' end::public.quiz_kind,
          p_answers, correct, question_count, now(), private.local_date(now(), student))
  returning id into attempt;
  return attempt;
end;
$$;

-- 11. Right answers and explanations, only for the caller's own submitted attempt, in any
--     plan status and for retired quizzes too.
create function public.quiz_attempt_review(p_attempt uuid)
returns table (question_id uuid, question_position integer, question text, options jsonb,
               chosen_index integer, correct_index integer, explanation text,
               source_video_id uuid, timestamp_seconds integer)
language sql stable security definer set search_path = ''
as $$
  select q.id, q.position, q.question, q.options, (a.answers ->> q.id::text)::integer,
         q.correct_index, q.explanation, q.source_video_id, q.timestamp_seconds
  from public.quiz_attempts a join public.questions q on q.quiz_id = a.quiz_id
  where a.id = p_attempt and a.user_id = (select auth.uid())
  order by q.position
$$;

-- 12. Reports: one per student per question (existing unique key), only on a quiz they have
--     submitted, reason at most 500 characters, no edits or deletes.
alter table public.question_reports
  add constraint question_reports_reason_length check (reason is null or char_length(reason) <= 500);
drop policy "question_reports_insert_own" on public.question_reports;
create policy "question_reports_insert_own" on public.question_reports
  for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.quiz_attempts a join public.questions q on q.quiz_id = a.quiz_id
    where q.id = question_reports.question_id and a.user_id = (select auth.uid())));
revoke update, delete, truncate on public.question_reports from anon, authenticated;

-- 13. Usage caps, shared by every server instance. One row per counted use; the caps count
--     rows (UTC days and months). An account's rows lose their user id when it is deleted, so
--     deleting an account does not reset the caps for everyone. Rows older than 40 days go.
--     ai_call: each model call, retries included. plan_search: each "suggest playlists" request.
--     youtube_search: each real search.list call (a cached search does not count).
create table private.usage_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('ai_call', 'plan_search', 'youtube_search')),
  user_id uuid references auth.users (id) on delete set null,
  used_at timestamptz not null default now(),
  refunded_at timestamptz                   -- set by refund_ai_call (HTTP 402); not counted
);
create index usage_events_kind_time on private.usage_events (kind, used_at);
create index usage_events_user_kind_time on private.usage_events (user_id, kind, used_at);
revoke all on private.usage_events from public, anon, authenticated;

create function private.usage_count(p_kind text, p_since timestamptz, p_user uuid default null)
returns integer language sql stable set search_path = ''
as $$
  select count(*)::integer from private.usage_events
  where kind = p_kind and used_at >= p_since and refunded_at is null
    and (p_user is null or user_id = p_user)
$$;
revoke execute on function private.usage_count(text, timestamptz, uuid) from public, anon, authenticated;

-- Counts one use, or raises the cap's error code. Returns the row id, so a call the provider
-- refused for an empty balance (HTTP 402) can be given back with refund_ai_call.
create function public.consume_usage(p_kind text)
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
  else
    raise exception 'Unknown usage kind.' using errcode = '22023';
  end if;
  insert into private.usage_events (kind, user_id) values (p_kind, student) returning id into used;
  delete from private.usage_events where used_at < now() - interval '40 days';
  return used;
end;
$$;

-- Marks one AI call as refunded, so it stops counting. Service role only, used only when the
-- provider answers HTTP 402 (prepaid balance empty), from src/server/db/usage-refund.ts.
-- The row stays, so real spend can still be seen. Works once per call.
create function public.refund_ai_call(p_id bigint)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update private.usage_events set refunded_at = now()
  where id = p_id and kind = 'ai_call' and refunded_at is null;
  return found;
end;
$$;
revoke execute on function public.refund_ai_call(bigint) from public, anon, authenticated;
grant execute on function public.refund_ai_call(bigint) to service_role;

-- What is left today: whether new AI work is paused for everyone (and until when), and how
-- many AI calls and playlist searches the caller has left. Shown on the dashboard and checked
-- before a quiz or plan is generated (a new quiz needs up to 4 calls).
create function public.usage_status()
returns table (ai_paused text, ai_resumes_on date, ai_calls_left integer, plan_searches_left integer,
               youtube_search_paused boolean)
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
    private.usage_count('youtube_search', day_start) >= private.youtube_searches_per_day_all_students();
end;
$$;

-- 14. Shared cache of YouTube playlist searches, so the same subject reuses one search.list
--     call. Public YouTube data only (playlist id, title, channel, description) and the
--     normalised subject; no student id. Read and written only by the service role in
--     src/server/db/youtube-search-cache.ts; row-level security is on with no policies, and
--     students have no privileges on it. Entries older than 7 days are ignored and deleted.
create table public.youtube_searches (
  query_key text primary key check (char_length(query_key) between 1 and 200),
  results jsonb not null check (jsonb_typeof(results) = 'array'),
  fetched_at timestamptz not null default now()
);
alter table public.youtube_searches enable row level security;
revoke all on public.youtube_searches from anon, authenticated;
create index youtube_searches_fetched_at on public.youtube_searches (fetched_at);

-- Every save by the app also deletes entries older than 7 days.
create function private.prune_youtube_searches()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.youtube_searches where fetched_at < now() - interval '7 days';
  return null;
end;
$$;
revoke execute on function private.prune_youtube_searches() from public, anon, authenticated;
create trigger youtube_searches_prune after insert or update on public.youtube_searches
  for each statement execute function private.prune_youtube_searches();

revoke execute on function public.quiz_allowance() from public, anon;
revoke execute on function public.unlock_quiz(uuid, uuid, uuid) from public, anon;
revoke execute on function public.submit_quiz_attempt(uuid, uuid, uuid, jsonb) from public, anon;
revoke execute on function public.quiz_attempt_review(uuid) from public, anon;
revoke execute on function public.consume_usage(text) from public, anon;
revoke execute on function public.usage_status() from public, anon;
grant execute on function public.quiz_allowance() to authenticated;
grant execute on function public.unlock_quiz(uuid, uuid, uuid) to authenticated;
grant execute on function public.submit_quiz_attempt(uuid, uuid, uuid, jsonb) to authenticated;
grant execute on function public.quiz_attempt_review(uuid) to authenticated;
grant execute on function public.consume_usage(text) to authenticated;
grant execute on function public.usage_status() to authenticated;

