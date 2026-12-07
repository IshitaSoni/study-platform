# Decisions

| Date | Decision | Reason |
| --- | --- | --- |
| 2026-12-02 | Sign-in uses Supabase Auth with the PKCE code flow and `/auth/callback`. | Server-side flow. An email link must be opened in the browser that requested it. |
| 2026-12-02 | Pages and server actions verify the user with `getUser()`; the proxy only refreshes the session with `getClaims()`. | `getUser()` confirms the session with Supabase on every protected request. |
| 2026-12-02 | Sign out ends the session in the current browser only. | Signing out on a shared computer should not sign a student out of their own phone. |
| 2026-12-02 | The server Supabase client calls `connection()` before anything else; pages read the user inside `<Suspense>`. | Supabase reads the clock, which Cache Components forbids during prerendering, including runtime prerendering where `cookies()` already resolves. |
| 2026-12-04 | Added the core-logic pack. Changed its YouTube client to send the key in a header and to skip repeated videos. | CLAUDE.md forbids keys in URLs; the scheduler rejects a repeated video. |
| 2026-12-07 | `GEMINI_MODEL` and `ANTHROPIC_MODEL` have no built-in default. | `gemini-2.5-flash` was retired on 2026-12-01; model names change often (CLAUDE.md says not to hard-code one). |
| 2026-12-07 | Daily caps and the cache sit behind interfaces, in memory for now. | Upstash is added before deployment; see docs/PROGRESS.md. |
| 2026-12-08 | Plans are saved with the student's own session; only `playlists` and `videos` are written with the service role key (`src/server/db/catalogue.ts`, server-only, signed-in required). | RLS gives students read-only access to the shared catalogue. |
| 2026-12-08 | One active plan per student is enforced by a partial unique index, plus a friendly check in server code. | RLS lets students write their own plans directly, so server code alone can be bypassed. |
| 2026-12-08 | Sections that end on the same day are merged, so a day has one quiz slot. | `day_goals` holds a single `quiz_section_id` per day. |
| 2026-12-08 | The browser sends choices and section layout, never a schedule; the server rebuilds the schedule when previewing and saving. | Never trust the browser. |
| 2026-12-07 | `/plans/new` and every plan action check the active-plan limit before any YouTube or AI call, through `checkStartGate`, which uses `canStartPlan` from `features/plans/limits.ts`. | No quota is spent on a plan that cannot be saved, and one rule serves the page, the actions and the save step. |
| 2026-12-07 | Failed AI calls are classified (busy, auth, model_not_found, network, …) and logged with provider, HTTP status, category and the provider's short error code only. | Shows the real cause on the server and a matching message to students, without logging keys, prompts or student data. |
