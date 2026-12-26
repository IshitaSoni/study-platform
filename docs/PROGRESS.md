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
- Deploy readiness (step 8, part 1): security headers with a Content-Security-Policy that allows the YouTube player (`src/config/security-headers.ts`), noindex for the beta (robots.txt, meta tag, `X-Robots-Tag`), 404 and error pages that show no error details, `/api/health` and a GitHub Action that calls it every 3 days, `.env.example` with names only, and `docs/deploy.md`.
- Quizzes: a section's quiz opens when its videos are done; 5 AI-written questions, graded in the database, results with explanations, retakes, extra quizzes, "Report this question", 3 quizzes a week. Shared usage caps in Postgres (AI calls, playlist searches, YouTube searches) and a shared search cache. Migration `20261222090000_quiz_rules.sql` (applied), tested in `supabase/tests/quiz-rules.test.ts`. Retiring a bad quiz: `docs/quizzes.md`. Cost: `docs/ai-budget.md`.
- Plans from a pasted playlist link (step 9): "Have a playlist already? Paste its link" on `/plans/new`, also offered below every set of search results; only the playlist id is read; Mixes, Liked videos and Watch later refused; skipped videos counted; 300 videos at most for every plan (`MAX_PLAYLIST_VIDEOS`); link checks 10 per student and 50 a day for everyone, counted only when YouTube is called; `plans.source` records search or link; "You have N searches left today" after the 7th search; exam subjects searched as "<subject> complete lectures"; anonymous daily counts in `private.daily_plan_stats`. Link flow, after the localhost review: check the link (no AI), then a card with the playlist details, "Use a different playlist", the subject, days, minutes and level (defaults: an hour a day and the days that takes), and a live estimate with a warning, all in the browser; "Show my plan" builds the preview (1 AI call, 2 with the retry; 0 when pressed again for the same playlist), then Create plan. Section naming now asks the AI only for each section's first video number, so it can no longer reorder videos (the cause of "The AI could not name the sections" on long playlists), with a 90-second limit. Migration `20261226090000_playlist_links.sql`, tested in `supabase/tests/playlist-links.test.ts`. **After deploying this step, clear the search cache once:** `delete from public.youtube_searches;`
- Streaks: a streak per plan with an automatic weekly rest day and a freeze every 15 days (`buildStreaks` in `features/streaks/streaks.ts`), best streak and total days studied across all plans. Read-only calendar at `/streaks` for any plan, a summary on the dashboard, "Day N of T" with on track or behind on the plan page and dashboard, a message after a long pause, and a completion message with "Start your next plan". Migration `20261219090000_streak_rules.sql` (applied). Design: `docs/streak-design.md`.

## Before deployment (do not skip)

- **BLOCKING before inviting anyone beyond the first small beta wave: shared playlist cache.** `previewPlan` and `createPlan` accept any playlist id and fetch it from YouTube; after the first preview (which calls the AI and so is capped), later previews with sections supplied make uncounted YouTube calls, and loading suggestion candidates is not counted either. Add a shared Postgres playlist cache (like `youtube_searches`), and count every cache miss against the YouTube caps. Decided 2026-12-26 (step 9 review).

- **Follow `docs/deploy.md`** (Vercel project, environment variables, Supabase Auth URLs, Google key restrictions, keep-alive secret, smoke test).
- **Backups:** chosen option 1 (weekly encrypted dump, 4 weeks). Do `docs/deploy.md` section 8.1 and 8.2, then the workflow is built; run the restore test (8.4) once.
- **Custom SMTP for sign-in emails** before inviting students (Supabase's built-in sender is for testing only).

- **Set a Google Cloud billing alert at about $16 a month** on the project that owns the Gemini key, and re-measure the cost per call when the model changes (`docs/ai-budget.md`).
- **The in-memory cache is for development only** for playlist and video data (`src/server/cache.ts`, 1 to 3 quota units per playlist). Searches (100 units) are already cached in Postgres. Add an Upstash Redis `Cache` before deployment so playlist data is shared between instances.
- Required settings (names only): `GEMINI_API_KEY`, `GEMINI_MODEL` (no built-in default, because model names retire), `YOUTUBE_API_KEY`, and for step 3 `SUPABASE_SERVICE_ROLE_KEY`.
- When paid plans exist: replace the unique index `plans_one_active_per_user` with a tier check (for example a trigger), and add a tier column; until then everyone is treated as free.

## Next

- If quizzes should keep a streak: add `quiz_attempts.taken_on` days to `studiedDays` in `features/streaks/history.ts` (the database already sets `taken_at` and `taken_on`).
- Notes export as PDF (P1).
- After the learning hub: require progress before a plan can be finished (for example 80% of videos done, or the end date passed), in the database as well as in `status.ts`.
- Editing a saved plan (shift days, rest days).
