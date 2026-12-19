# Progress

## Built

- Auth: email link and Google, sign out, protected dashboard.
- Core logic pack: scheduler, sections, ranking, streaks, quiz filter and pipeline, AI providers, YouTube client.
- Plan creation: signed-in students enter a subject, days, daily minutes and level at `/plans/new`, get ranked playlist suggestions, choose one, preview the sections and day-by-day schedule (with options when it does not fit), and save it.
- Free tier: one active plan, checked in server code and enforced by the database (migration `20261208090000_one_active_plan_per_student.sql`; push it with `pnpm db:migrate` after reviewing it).
- Plan page `/plans/[id]` with Pause, Resume and Mark as finished, each with a confirmation step. Dashboard groups plans into Active, Paused plans and Completed. At most 3 saved plans (active + paused). Resuming rebuilds the rest of the schedule from today with `rebalanceSchedule`. Needs migrations `20261209090000_plan_status_changes.sql` (status history, rules and the saved-plan cap) and `20261209100000_lock_plan_columns.sql` (students cannot change a plan's owner, dates or length); push them before using these pages, then regenerate `src/server/db/types.ts` (the new table was added to it by hand). Database rules are tested in `supabase/tests/plan-rules.test.ts`.
- At most 5 new plans per student in any rolling 30 days, any status (migration `20261214090000_new_plans_per_30_days.sql`; review, then `pnpm db:migrate --dry-run`, `pnpm db:migrate`, and `pnpm db:types`; the new table was added to the types by hand).
- Plan pages by status (`planAccess`): active overview with today's goal, catch-up, sections with quiz days and the day-by-day list; paused read-only overview; completed summary. Dashboard cards show the status as text. Continue opens the next unfinished video in the hub.

- Learning hub `/plans/[id]/watch/[videoId]` (active plans only): YouTube IFrame player, course sidebar, Previous and Next, Mark as complete (also when a video ends), resume from the saved position, "Next video" offer without autoplay, notes placeholder. Database rules in migration `20261215090000_progress_rules.sql` (applied).
- Notes in the hub: Tiptap editor below the video with autosave, timestamps, basic formatting and a draggable divider; read-only notes on paused and finished plans; Markdown export from the plan page in every status. Database rules in migration `20261217090000_notes_rules.sql` (applied).
- Streaks: a streak per plan with an automatic weekly rest day and a freeze every 15 days (`buildStreaks` in `features/streaks/streaks.ts`), best streak and total days studied across all plans. Read-only calendar at `/streaks` for any plan, a summary on the dashboard, "Day N of T" with on track or behind on the plan page and dashboard, a message after a long pause, and a completion message with "Start your next plan". Migration `20261219090000_streak_rules.sql` (applied). Design: `docs/streak-design.md`.

## Before deployment (do not skip)

- **The in-memory daily caps are for development only.** `MemoryUsageLimiter` (`src/server/ai/usage.ts`) resets whenever the server restarts and counts separately on every server instance, so on a serverless host a student can get far more than the cap. Do not rely on it in production. Add an Upstash Redis implementation of `UsageLimiter` and select it in `getUsageLimiter()`.
- **The in-memory cache is for development only.** `src/server/cache.ts` uses `MemoryCache`, so YouTube search results (100 quota units each) and playlist data are lost on restart and not shared between instances. Add an Upstash Redis `Cache` before deployment, otherwise the 10,000 units a day of YouTube quota can run out quickly.
- Required settings (names only): `GEMINI_API_KEY`, `GEMINI_MODEL` (no built-in default, because model names retire), `YOUTUBE_API_KEY`, and for step 3 `SUPABASE_SERVICE_ROLE_KEY`.
- When paid plans exist: replace the unique index `plans_one_active_per_user` with a tier check (for example a trigger), and add a tier column; until then everyone is treated as free.

## Next

- Quizzes. **The quiz step must make the database set `quiz_attempts.taken_at`** (and the student's local day, as `progress.completed_on` does): today a student can send any time, so a quiz day could be faked. Then add quiz days to `studiedDays` in `features/streaks/history.ts`, so a quiz keeps a streak too.
- Notes export as PDF (P1).
- After the learning hub: require progress before a plan can be finished (for example 80% of videos done, or the end date passed), in the database as well as in `status.ts`.
- Pasting your own playlist link (PRD 6.1) and editing a saved plan (shift days, rest days).
