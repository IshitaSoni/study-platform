-- Free tier: one active plan per student, enforced by the database.
--
-- The app also checks this before saving, to show a friendly message. This index is
-- the real guarantee: row-level security lets a signed-in student insert and update
-- their own plans directly through the API, so a rule that lives only in server code
-- could be bypassed, or lost in a race between two requests.
--
-- Only plans with status 'active' count. Paused, completed and abandoned plans do not,
-- so finishing or archiving a plan frees the slot (the limit applies to starting a
-- second plan, never to finishing the first).
--
-- If a student already has two active plans, this statement fails and nothing changes.
-- Check first:  select user_id, count(*) from public.plans
--               where status = 'active' group by user_id having count(*) > 1;
--
-- When paid plans exist: drop this index and enforce the limit by tier instead, for
-- example with a trigger that counts a student's active plans and allows more than one
-- only when their tier is paid. Until a tier column exists, every student is treated as
-- free (see src/features/plans/limits.ts).
create unique index plans_one_active_per_user
  on public.plans (user_id)
  where status = 'active';
