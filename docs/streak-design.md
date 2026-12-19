# Step 6: streak design, version 2

Agreed and built on branch `feat/streaks`. It replaces the first design (rest days and freezes placed by the student). The reasons are in `docs/decisions.md`.

## Decided on 2026-12-20
1. Rest days and freezes are used only when there is a streak to protect.
2. Catch-up days count like any other day. The calendar page says "Catch-up days are a good day for your weekly rest".
3. An overnight pause does not skip the day of the pause: it still needs a video, a rest day or a freeze.

## 1. Plan day
- "Day 12 of 32 · 20 days to go". N counts calendar days from the start date, paused days included. T runs from the start date to the last day in the current schedule.
- T can also shrink: if a student is ahead when they resume, the rebuilt schedule can end earlier.
- Last day: "Day 30 of 30 · last day". After it: "Day 33 of 30 · 3 days past your planned end".
- "On track", or "Behind: 2 videos, about 25 min", from the existing catch-up list. Shown on the plan page and dashboard.

## 2. Streak
- Worked out from history on every read; nothing about rest or freeze is stored. One pure function goes through the days of all the student's plans in order, with one shared record of rest days and freezes used.
- A forgiven day adds 1, because you define the streak as consecutive kept days. So 7 studied days, a rest day and a freeze show 9, then a skip shows 0. A streak always starts with a studied day.
- Rest comes first, once per Monday–Sunday week. Then a freeze, if the last one was 15 or more days earlier (14 is too soon).
- Your example depends on the weekday. If day 1 is a Saturday, day 10 is a Monday with a new rest day, so that skip does not break the streak. The tests will cover both.
- Today is never missed until it ends; until then the streak shows yesterday's count.
- On a day when the student switches plans, one rest day or freeze covers that date for both plans.
- The first day of a plan counts like any other day.
- Once every video is done, later days are not missed, even if the plan isn't marked finished yet. The streak stays at its final value.
- Quizzes: the function takes a list of studied days, so quiz days can be added later. That step must make the database set `quiz_attempts.taken_at`, because a student can send any value today.

## 3. Pause and resume
- At least one whole day paused: streak 0. Same-day pause and resume: no effect.
- Paused days are the whole days in between, plus the pause day if nothing was studied on it. So pausing on day 10 before studying and resuming on day 12 gives "You've been away 2 days. Your plan now ends on <date>", then "Day 12 of 32" with streak 0.
- The message shows on the plan page for the rest of the day they resume. It comes from the status history, so nothing new is stored.
- The Pause confirmation must change. It now says paused days never count as missed; it would say "If a whole day passes before you resume, your streak goes back to 0. Your end date moves."
- The existing resume schedule logic stays, with one fix: resuming a plan with every video done would delete its later days and move its end date, so it will leave the schedule alone.

## 4. Lifetime stats
- Best streak in any one plan, and distinct days studied across all plans.
- Limit: they are worked out from saved plans. The app has no delete-plan button, but the API allows deleting one, and its days would go with it.

## 5. Completion
- When the last video is done: "You finished on time", or "N days early" or "N days late", comparing the last completion day with the planned end.
- "Start your next plan" must finish this plan first, because only one can be active. It opens the existing "Finishing is permanent" confirmation, then goes to `/plans/new`. If a limit blocks a new plan, the button is disabled with the reason, and "Mark as finished" still works.

## 6. Pages
- **`/streaks?plan=<id>&month=YYYY-MM`:** opens on the active plan, with a selector for paused and finished ones. Monday-first, previous and next month links, and your notice word for word.
- Each day has an icon and text: studied, rest (automatic), freeze (automatic), missed, paused, today, upcoming. Today shows its label plus "studied" once that's true. Days outside the plan are plain dates.
- **Dashboard:** plan day, on track or behind, current streak, studied today yes/no, best streak, total days studied, and a link to the calendar.
- **Timezone, kept from version 1:** new students get their timezone saved on `/plans/new` before their first plan. The calendar says "Days are counted in Asia/Kolkata", with a button to use this device's timezone if it differs.

## 7. Code and docs
- Rewrite `features/streaks/streaks.ts` and its tests. The old monthly freeze and "paused days keep a streak alive" rules go. `planSummary` uses `completed_on`, so its "days studied" matches the calendar.
- `docs/decisions.md` (marking the replaced decisions), `docs/PROGRESS.md` and `docs/streak-design.md` in the same branch.
- `CLAUDE.md` and PRD 6.3 used to say one freeze a month and planned rest days. Those lines now match.

## 8. Tests
- **Pure:** every case you listed, plus the overnight pause, all videos done but not finished, days past the planned end, and a timezone change that puts a resume date before its pause date.
- **Database:** your example and the pause version, seeded through the real migrations and read back as the student; `completed_on` cannot be forged; `streak_days` is select only; one student cannot read another's data.

## Migration: `20261219090000_streak_rules.sql`
I ran this on a throwaway in-memory Postgres with your real migrations. The backfill used the student's timezone, forged dates were ignored, a student's insert, update and delete on `streak_days` were all refused (42501), and another student saw 0 rows. Applied to Supabase on 2026-12-20.

```sql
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
```
