-- Row-level security. Every table has RLS enabled.
-- Per-user tables: a user can only touch rows where they are the owner.
-- Shared catalogue tables (playlists, videos, quizzes, questions): readable by
-- signed-in users, writable only by the server with the service role (which
-- bypasses RLS), so no write policies exist for them.

alter table public.profiles enable row level security;
alter table public.playlists enable row level security;
alter table public.videos enable row level security;
alter table public.plans enable row level security;
alter table public.sections enable row level security;
alter table public.section_videos enable row level security;
alter table public.day_goals enable row level security;
alter table public.day_goal_videos enable row level security;
alter table public.progress enable row level security;
alter table public.notes enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.question_reports enable row level security;
alter table public.streak_days enable row level security;

-- Ownership helpers. SECURITY DEFINER avoids recursive policy evaluation; each
-- one only ever answers for the current user (auth.uid()).
create function public.owns_plan(p_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.plans where id = p_plan_id and user_id = (select auth.uid())
  );
$$;

create function public.owns_section(p_section_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sections s
    join public.plans p on p.id = s.plan_id
    where s.id = p_section_id and p.user_id = (select auth.uid())
  );
$$;

create function public.owns_day_goal(p_day_goal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.day_goals d
    join public.plans p on p.id = d.plan_id
    where d.id = p_day_goal_id and p.user_id = (select auth.uid())
  );
$$;

revoke execute on function public.owns_plan(uuid) from public, anon;
revoke execute on function public.owns_section(uuid) from public, anon;
revoke execute on function public.owns_day_goal(uuid) from public, anon;
grant execute on function public.owns_plan(uuid) to authenticated;
grant execute on function public.owns_section(uuid) to authenticated;
grant execute on function public.owns_day_goal(uuid) to authenticated;

-- Profiles (created by trigger, so no insert policy) ------------------------
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Shared catalogue: read-only for signed-in users ---------------------------
create policy "playlists_read" on public.playlists
  for select to authenticated using (true);
create policy "videos_read" on public.videos
  for select to authenticated using (true);
create policy "quizzes_read" on public.quizzes
  for select to authenticated using (true);
create policy "questions_read" on public.questions
  for select to authenticated using (true);

-- Plans and their children --------------------------------------------------
create policy "plans_own" on public.plans
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "sections_own" on public.sections
  for all to authenticated
  using (public.owns_plan(plan_id))
  with check (public.owns_plan(plan_id));

create policy "section_videos_own" on public.section_videos
  for all to authenticated
  using (public.owns_section(section_id))
  with check (public.owns_section(section_id));

create policy "day_goals_own" on public.day_goals
  for all to authenticated
  using (public.owns_plan(plan_id))
  with check (
    public.owns_plan(plan_id)
    and (section_id is null or public.owns_section(section_id))
    and (quiz_section_id is null or public.owns_section(quiz_section_id))
  );

create policy "day_goal_videos_own" on public.day_goal_videos
  for all to authenticated
  using (public.owns_day_goal(day_goal_id))
  with check (public.owns_day_goal(day_goal_id));

-- Progress, notes, attempts: owner only, and the plan must also be theirs ---
create policy "progress_own" on public.progress
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_plan(plan_id));

create policy "notes_own" on public.notes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.owns_plan(plan_id));

-- Attempts are append-only for users (no update), but can be deleted.
create policy "quiz_attempts_select_own" on public.quiz_attempts
  for select to authenticated using (user_id = (select auth.uid()));
create policy "quiz_attempts_insert_own" on public.quiz_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.owns_plan(plan_id));
create policy "quiz_attempts_delete_own" on public.quiz_attempts
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "question_reports_select_own" on public.question_reports
  for select to authenticated using (user_id = (select auth.uid()));
create policy "question_reports_insert_own" on public.question_reports
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "streak_days_own" on public.streak_days
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- All policies are TO authenticated, so anonymous visitors get nothing.
