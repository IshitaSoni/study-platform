-- Students cannot rewrite the key facts of their own plans.
--
-- Row-level security lets a signed-in student update their own plans directly through
-- the API, and the policy cannot tell one column from another. Without this, a student
-- could move a plan to another account, change its dates, or stretch its length.
--
-- For students (the 'authenticated' and 'anon' roles), an update to plans may not change:
--   user_id                  never
--   start_date, created_at   never
--   duration_days            only when the same update resumes the plan
--                            (status paused -> active) and makes it longer, which is how
--                            the app resumes a plan that no longer fits (at most 365 days,
--                            the existing check on the column)
--   status                   only through plans_status_guard (20261209090000), which
--                            already allows exactly the documented changes
-- updated_at is set by plans_updated_at on every update, so it needs no rule here.
-- Subject, level, daily_minutes and playlist_id stay editable for now.
--
-- The database owner and the service role are not limited, so a plan can still be
-- fixed by hand. The function runs as the caller (security invoker), because the rule
-- depends on who that caller is.
--
-- Error code: PL003 (column cannot be changed).

create function private.plan_columns_lock()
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
  return new;
end;
$$;

revoke execute on function private.plan_columns_lock() from public, anon, authenticated;

create trigger plans_columns_lock
  before update on public.plans
  for each row execute function private.plan_columns_lock();
