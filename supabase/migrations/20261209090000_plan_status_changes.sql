-- Pause, resume and finish plans.
--
-- 1. plan_status_changes keeps a history of each plan's status, one row per change,
--    dated in the student's own timezone. It is how the app knows which days a plan
--    was active, so paused and finished days never count as missed, and how many
--    days a plan had used when it was paused, so it resumes where it stopped.
-- 2. A trigger on plans checks every status change and writes the history row.
--    It runs in the database because row-level security lets students update their
--    own plans directly through the API, so rules that live only in server code
--    could be bypassed. The rules match src/features/plans/status.ts and limits.ts:
--      a new plan starts active, and a student can have at most 3 saved plans
--      (active + paused; completed plans do not count)
--      active -> paused
--      paused -> active       (the unique index allows only one active plan)
--      active -> completed
--      paused -> completed
--    A completed plan stays completed. 'abandoned' is not used by the app.
--    Only a new plan can add a saved plan (pausing and resuming keep the count, and a
--    completed plan never comes back), so the cap is checked on insert only.
--    Error codes: PL001 saved-plan cap, PL002 change not allowed.
-- Students can read their own history but never write it; only the trigger does.

-- 1. History ----------------------------------------------------------------
create table public.plan_status_changes (
  id uuid primary key default gen_random_uuid(),
  -- Order of the changes; timestamps can tie.
  seq bigint generated always as identity,
  plan_id uuid not null references public.plans (id) on delete cascade,
  status public.plan_status not null,
  -- Calendar date of the change in the student's timezone (profiles.timezone).
  changed_on date not null,
  changed_at timestamptz not null default now()
);

create index plan_status_changes_plan_idx on public.plan_status_changes (plan_id, seq);

alter table public.plan_status_changes enable row level security;

create policy "plan_status_changes_select_own" on public.plan_status_changes
  for select to authenticated
  using ((select private.owns_plan(plan_id)));

-- Plans that exist already: their history starts on their start date. A plan that is
-- already paused or completed gets a second row dated on its last update.
insert into public.plan_status_changes (plan_id, status, changed_on, changed_at)
select id, 'active', start_date, created_at from public.plans;
insert into public.plan_status_changes (plan_id, status, changed_on, changed_at)
select id, status, updated_at::date, updated_at from public.plans where status <> 'active';

-- 2. Rules (before the change) and history (after it) ------------------------
create function private.plan_status_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_count integer;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'active' then
      raise exception 'A new plan must start as active.' using errcode = 'PL002';
    end if;
    -- One student's new plans are checked one at a time, so two at once cannot both pass.
    perform pg_advisory_xact_lock(hashtext(new.user_id::text));
    select count(*) into saved_count
      from public.plans
      where user_id = new.user_id and status in ('active', 'paused');
    if saved_count >= 3 then
      raise exception 'A student can have at most 3 saved plans.' using errcode = 'PL001';
    end if;
  elsif not (
    (old.status = 'active' and new.status in ('paused', 'completed'))
    or (old.status = 'paused' and new.status in ('active', 'completed'))
  ) then
    raise exception 'A plan cannot change from % to %.', old.status, new.status
      using errcode = 'PL002';
  end if;
  return new;
end;
$$;

create function private.plan_status_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text;
  local_today date;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;

  select p.timezone into tz from public.profiles p where p.id = new.user_id;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  local_today := (now() at time zone tz)::date;

  insert into public.plan_status_changes (plan_id, status, changed_on)
  values (new.id, new.status, local_today);
  return null;
end;
$$;

revoke execute on function private.plan_status_guard() from public, anon, authenticated;
revoke execute on function private.plan_status_history() from public, anon, authenticated;

-- BEFORE, so a refused change gets its own error before the unique index is checked.
create trigger plans_status_guard
  before insert or update of status on public.plans
  for each row execute function private.plan_status_guard();

-- AFTER, so the plan row exists when its first history row is written.
create trigger plans_status_history
  after insert or update of status on public.plans
  for each row execute function private.plan_status_history();
