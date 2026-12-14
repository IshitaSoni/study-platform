-- At most 5 new plans per student in any rolling 30 days.
--
-- The saved-plan cap (3 active + paused) can be sidestepped by finishing plans: a
-- finished plan frees its place, and making a plan costs YouTube quota and AI calls.
-- This caps how many plans a student can create, whatever happens to them afterwards.
--
-- 1. plan_creations records each new plan: who and when. It has no foreign key to
--    plans, so the record stays when a plan is deleted (students can delete their own
--    plans, so counting rows in plans could be reset by deleting finished ones). It is
--    removed with the student's account. Students can read their own records, so the
--    app can say when the next plan is allowed, but never write or delete them.
-- 2. plan_status_guard (from 20261209090000) also checks the new limit when a plan is
--    inserted, under the same per-student advisory lock, and writes the record. If the
--    insert fails later (for example on the one-active-plan index), the record is
--    rolled back with it.
--
-- The numbers match MAX_NEW_PLANS and NEW_PLAN_WINDOW_DAYS in
-- src/features/plans/limits.ts; change both together.
-- Error codes: PL001 saved-plan cap, PL002 change not allowed, PL004 new-plan limit.

-- 1. Record of new plans ---------------------------------------------------------
create table public.plan_creations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- No foreign key: the record outlives the plan.
  plan_id uuid not null,
  created_at timestamptz not null default now()
);

create index plan_creations_user_idx on public.plan_creations (user_id, created_at);

alter table public.plan_creations enable row level security;

create policy "plan_creations_select_own" on public.plan_creations
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Plans that exist already count from when they were created.
insert into public.plan_creations (user_id, plan_id, created_at)
select user_id, id, created_at from public.plans;

-- 2. The guard, with the new check -----------------------------------------------
create or replace function private.plan_status_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_count integer;
  recent_count integer;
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

    -- Checked first: if it is reached, finishing a plan would not help.
    select count(*) into recent_count
      from public.plan_creations
      where user_id = new.user_id and created_at > now() - interval '30 days';
    if recent_count >= 5 then
      raise exception 'A student can create at most 5 plans in 30 days.' using errcode = 'PL004';
    end if;

    select count(*) into saved_count
      from public.plans
      where user_id = new.user_id and status in ('active', 'paused');
    if saved_count >= 3 then
      raise exception 'A student can have at most 3 saved plans.' using errcode = 'PL001';
    end if;

    insert into public.plan_creations (user_id, plan_id) values (new.user_id, new.id);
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

-- create or replace keeps the earlier grants; repeated so this file stands on its own.
revoke execute on function private.plan_status_guard() from public, anon, authenticated;
