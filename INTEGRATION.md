# Core logic pack: integration notes

Pure, tested logic for the plan engine. It has no pages, no routes and no database code. Copy the `src/` folders into your repo's `src/`.

## What is inside

| Folder | What it does |
| --- | --- |
| `src/lib/dates.ts` | Calendar-date helpers (plain `YYYY-MM-DD` strings, timezone-safe) |
| `src/features/plans/scheduler.ts` | Deterministic day-by-day schedule: 80% daily capacity, buffer day every 7th day, quiz slot at each section end, long videos split across days, shortfall report, re-balance after missed days |
| `src/features/plans/sections.ts` | Checks the AI's sectioning and falls back to even sections by duration |
| `src/features/plans/rank.ts` | Playlist scoring (relevance, duration fit, level fit, quality) |
| `src/features/plans/limits.ts` | Product free-tier limits (1 active plan, 3 extra quizzes a week) |
| `src/features/streaks/streaks.ts` | Current and longest streak, rest and freeze days, calendar month statuses |
| `src/features/quizzes/filter.ts` | Drops malformed AI questions, applies reviewer verdicts |
| `src/features/quizzes/generate.ts` | Quiz pipeline: draft, filter, AI review, keep approved |
| `src/server/ai/*` | Swappable provider interface: Gemini (default) and Claude, Zod schemas, prompts, JSON retry logic |
| `src/server/youtube/*` | YouTube Data API client with caching hooks, playlist URL and duration parsing |

Every module has a `*.test.ts` next to it (99 tests).

## After copying

1. Run `pnpm typecheck` and `pnpm test`. The tests were run here with a small stand-in for Vitest, and the types were checked with stand-ins for Zod and Vitest, so the first real run in your repo is the true check.
2. If a file already exists in your repo with the same path (for example in `src/server/ai`), keep what is already working and merge, rather than overwriting blindly.
3. Set `GEMINI_MODEL` in your environment to a current model name from Google AI Studio. The default in the code may be out of date.
4. The code uses relative imports only, so no path alias is needed.

## Not included on purpose

- Database migrations: your repo's schema is the source of truth.
- Routes, pages and server actions: these come next (plan wizard, plan creation, learning hub).
