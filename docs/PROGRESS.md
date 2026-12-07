# Progress

## Built

- Auth: email link and Google, sign out, protected dashboard.
- Core logic pack: scheduler, sections, ranking, streaks, quiz filter and pipeline, AI providers, YouTube client.
- Plan creation, step 2: signed-in students enter a subject, days, daily minutes and level at `/plans/new` and get ranked playlist suggestions.

## Before deployment (do not skip)

- **The in-memory daily caps are for development only.** `MemoryUsageLimiter` (`src/server/ai/usage.ts`) resets whenever the server restarts and counts separately on every server instance, so on a serverless host a student can get far more than the cap. Do not rely on it in production. Add an Upstash Redis implementation of `UsageLimiter` and select it in `getUsageLimiter()`.
- **The in-memory cache is for development only.** `src/server/cache.ts` uses `MemoryCache`, so YouTube search results (100 quota units each) and playlist data are lost on restart and not shared between instances. Add an Upstash Redis `Cache` before deployment, otherwise the 10,000 units a day of YouTube quota can run out quickly.
- Required settings (names only): `GEMINI_API_KEY`, `GEMINI_MODEL` (no built-in default, because model names retire), `YOUTUBE_API_KEY`, and for step 3 `SUPABASE_SERVICE_ROLE_KEY`.

## Next

- Step 3: plan preview (sections and schedule, shortfall options) and saving, with a migration for one active plan per student.
