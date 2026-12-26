# AI budget and usage caps

Budget: at most **$20 a month** for AI calls. The caps below are named settings in
`supabase/migrations/20261222090000_quiz_rules.sql`; change them there (with a new migration).

## Measured on 2026-12-22

Five real calls with the dev key, using the app's own prompts and a public playlist on
"linear algebra" (8 playlists loaded for ranking). Only the call type, token counts and the
model version were recorded; no prompt or reply. Model version reported by Gemini:
`gemini-3.1-flash-lite`.

| Call | Input tokens | Output tokens (incl. thinking) | Cost |
| --- | --- | --- | --- |
| Plan: rank playlists | 1,272 | 667 | $0.00132 |
| Plan: name sections | 7,360 | 1,849 | $0.00461 |
| Quiz: draft 7 questions | 591 | 1,112 | $0.00182 |
| Quiz: draft 7 questions | 467 | 1,205 | $0.00192 |
| Quiz: review | 1,340 | 284 | $0.00076 |

Prices, fetched on 2026-12-22 from Google's pricing page
(https://ai.google.dev/gemini-api/docs/pricing, which now redirects to
https://aistudio.google.com/docs/pricing), Gemini 3.1 Flash-Lite, paid Standard tier:
**$0.25 per 1M input tokens** (text) and **$1.50 per 1M output tokens, including thinking
tokens**. No context-length tiers for this model. Cost of a call = input × $0.25/1M + output × $1.50/1M.

- A new quiz (draft + review): about **$0.0026** (2 calls, more with a retry).
- A new plan (rank + sections): about **$0.0059** (2 calls). The section-naming call grows with
  the playlist's length, so very long playlists cost more.
- Average over the five calls: **$0.0021 a call**.

**Re-measured on 2026-12-26** after the section call changed to return each section's first
video number instead of copying every video id (step 9 review): three public playlists of 141
to 150 videos took 7,016 to 7,118 input and 221 to 227 output tokens, about **$0.0021 a call**
(was $0.0046), in under 2 seconds. The caps below are unchanged and now have more headroom.

## How the caps follow

- **Monthly, all students: 6,500 calls.** $20 ÷ cost per call. With the average ($0.0021) that
  would allow about 9,500 calls; if every call were plan creation ($0.0030 a call) about 6,700.
  6,500 keeps the month under $20 even then (about $19.30), and at the average mix it is about
  $13.60.
- **Daily, all students: 250 calls.** About 6,500 ÷ 26, so a busy day is allowed but one day can
  never use the whole month.
- **Per student, daily: 30 calls.** About 7 new quizzes or plans with retries; one student can
  use at most 12% of a day's shared calls.
- When a global cap is reached, new quizzes and plans pause for everyone with a message saying
  when they resume (tomorrow, or the 1st of next month). Quizzes already written keep working:
  opening, retaking and reviewing use no AI.
- HTTP 402 (prepaid balance empty): students see "AI features are paused for now. Please try
  again later."; the call is marked refunded and counts against nothing.

YouTube (10,000 units a day): a search costs 100 units, so searches are capped at **80 a day
for everyone** (8,000 units, leaving room for playlist and video lookups at 1 unit each) and
**10 a day per student**, and cached for 7 days by subject.

**Playlist links** (step 9): checking a pasted link costs 1 unit for the playlist's details plus
2 units per 50 videos (`playlistItems.list` and `videos.list`): 3 units for a typical 40-video
playlist, **13 units for the largest allowed (300 videos)**, and 1 unit when the playlist is
private, missing or over 300 videos. A check is counted only when YouTube is actually called (not
for a malformed link, a Mix, Liked videos or Watch later, or a playlist already in the server's
cache): **10 a day per student, 50 a day for everyone**.

| Daily YouTube budget | Units |
| --- | --- |
| Searches: 80 × 100 | 8,000 |
| Link checks, worst case: 50 × 13 | 650 |
| **Total** | **8,650 of 10,000** |
| Left for loading suggested playlists and repeated fetches | 1,350 |

Known gap (blocking before the second beta wave, see `docs/PROGRESS.md`): the preview and Create
steps fetch the playlist again, which is free when the in-process cache still has it but can cost
the same again on another server instance, and loading suggestion candidates (up to 8 playlists,
about 24 to 100 units per uncached request) is not counted. A shared Postgres playlist cache with
counted misses will close it.

## Billing alert

Set a **Google Cloud budget alert at about $16** (80% of the budget) on the project that owns
the Gemini API key: Cloud Console → Billing → Budgets & alerts → Create budget, scope it to that
project, amount $20, alert thresholds 80% and 100%. Gemini's free tier is for development only
(CLAUDE.md); check Google's terms before real students use the app.

## Re-measuring

Re-measure when the model (`GEMINI_MODEL`) or the prompts change: run a handful of real calls,
record only token counts per call type (the providers' `onUsage` callback gives numbers only),
fetch the current prices from the pricing page, and redo the sums above.
