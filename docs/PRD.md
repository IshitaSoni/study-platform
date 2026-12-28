# Product Requirements Document: YouTube-Powered LMS for Students

Nov 28, 2026 · @Ishita

## 1. Overview and vision

**Working title:** Study Platform (placeholder; final name to be chosen later)

The product turns any YouTube playlist into a structured course: a student enters a subject and a deadline, and gets a vetted playlist, a day-by-day plan, a notes workspace beside the video, and AI quizzes on what they have covered.

**The problem.** YouTube holds excellent free courses, but students struggle in four places:

- They cannot tell which playlist is worth following.
- A 60-hour playlist has no schedule, so it gets abandoned.
- Notes live in separate apps, away from the video.
- Nothing tests whether they actually understood a lecture.

**The solution.** One place that picks the course, paces it to the student's timeline, keeps notes next to the video, and checks understanding with quizzes. A streak calendar keeps the habit going.

**Primary audience.** School, college and self-taught students in India and globally who learn from YouTube (exam prep, university subjects, programming, ML, aptitude).

## 2. Goals, non-goals and success metrics

The v1 goal is that a student who starts a plan finishes it, and learns something measurable along the way.

**Goals**

- Generate a usable, paced study plan in under 60 seconds from a subject and a duration.
- Keep the video, notes and quiz in one screen so the student never switches tabs.
- Build a daily habit through streaks and visible progress.
- Verify understanding through AI quizzes tied to the exact sections covered.

**Non-goals for v1**

- Hosting or re-uploading video content (all playback stays on YouTube).
- Creator tools, course marketplaces or paid content.
- Live classes, teacher dashboards or institutional LMS integrations (LTI, Moodle).
- Offline video download (not permitted by YouTube's terms).

**Success metrics**

| Metric          | Definition                                   | Target (first 3 months after launch) |
| --------------- | -------------------------------------------- | ------------------------------------ |
| Plan activation | Signups who generate a plan                  | 70%                                  |
| Day-7 retention | Users active on day 7 after first plan       | 35%                                  |
| Plan completion | Plans finished within 1.25x planned duration | 25%                                  |
| Quiz engagement | Active users taking at least 1 quiz per week | 50%                                  |
| Notes usage     | Active users who write notes in a session    | 40%                                  |
| Median streak   | Median longest streak among active users     | 5 days                               |

Targets are initial hypotheses to be revised after the beta.

## 3. Target users and example story

The product serves three student types who all learn from free video but need structure.

| Persona                   | Situation                                                   | What they need                                                                |
| ------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Semester student          | Has 4 to 8 weeks before exams and a syllabus to cover       | Playlists matched to the syllabus topics, with a plan that fits the exam date |
| Skill builder             | Wants to learn ML, web development or DSA alongside college | A realistic daily load (for example 1 to 2 hours) and proof of progress       |
| Competitive exam aspirant | Follows long playlists for a fixed exam date                | Strict pacing, revision days and frequent quizzes                             |

**Example story: "Learn ML in 30 days"**

Ananya, a third-year student, types "Machine Learning" and "30 days". She tells the app she can study 1.5 hours a day. The platform suggests three well-regarded playlists, shows the total length and level of each, and she picks one. It splits the playlist into 4 sections (for example foundations, supervised learning, neural networks, projects) and gives her a daily goal: the videos to watch, plus a short quiz at the end of each section. She watches the video on top, types notes in the panel below it, takes the quiz, and sees her streak grow.

## 4. Scope and platform strategy

Build a responsive website first, then a mobile app once the core loop proves itself.

| Phase   | Platform                                                      | Scope                                                                                                 |
| ------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1 (MVP) | Responsive website (desktop first, usable on mobile browsers) | Plan generator, learning hub with video and notes, streak calendar, AI quiz, email and Google sign-in |
| 2       | Installable web app (PWA)                                     | Reminders via web push, offline notes, home-screen install                                            |
| 3       | Native mobile app (iOS and Android)                           | Push notifications, widgets for streaks, better note-taking on small screens                          |

**Why web first.** Students mostly study on laptops, notes need a keyboard, and a web launch avoids app store review while the product is still changing. The PWA step is a low-cost bridge before committing to native apps.

**Keeping mobile cheap later.** The backend is an API-first design, so the mobile app reuses the same endpoints. We recommend React Native (or Expo) in phase 3 to share TypeScript code and types with the web app.

**In scope for the MVP**

- English only: interface, playlists and quizzes. Other languages are out of scope for now.
- Public YouTube playlists only; no private or unlisted content.
- Individual learners only, no teams or classes.

**Out of scope for the MVP:** payments, social features (leaderboards, friends), certificates, and an admin content marketplace.

## 5. Core user flow

A new student reaches their first daily goal in about two minutes.

1. **Sign up** with Google or email.
2. **Enter the goal:** subject (for example "Machine Learning"), duration (for example 30 days), daily study time, and level (beginner, intermediate, advanced).
3. **Review suggestions:** the platform shows 3 to 5 playlists, each with total length, video count, level, channel, and a short "why this fits" note.
4. **Pick a playlist** (or paste their own playlist link).
5. **Preview the plan:** sections and a day-by-day schedule. The student can shift days, mark rest days, or change the daily time, and the plan re-balances.
6. **Start Day 1** in the learning hub: video on top, notes panel below.
7. **Mark videos complete**, which updates progress and the streak calendar.
8. **Take the section quiz** when a section ends (and an optional quick quiz at the end of any day).
9. **Catch up automatically:** if the student misses days, the platform offers to re-spread the remaining videos across the days left.

## 6. Features

Four core features make up the MVP; the rest are phase 2 and later. Priority: P0 = must ship in MVP, P1 = fast follow, P2 = later.

### 6.1 AI Plan Generator (P0)

- Takes subject, duration, daily time and level (search only).
- Suggests ranked YouTube playlists with length, level, channel and fit reasoning.
- Accepts a pasted playlist link as an alternative ("Have a playlist already? Paste its link"), also offered below every set of search results. Only the playlist id is read from the link; Mixes, Liked videos and Watch later are refused with a plain message, and private or missing playlists say so. The student sees the title, channel, number of videos, total length and how many videos were skipped (private, deleted or unavailable), can edit the plan's subject (the playlist title by default, up to 100 characters), and chooses the days and the time a day in the same card; no level is asked, and a link plan has none. These start at 1 h a day and the days that takes, not at the search form's values. A line under the fields, worked out in the browser as the student types (no AI or server call), says for example "128 videos, 20 h 47 min: at 1 h 30 min a day that is N days" and warns when the chosen days are too few. "Use a different playlist" clears the card. "Show my plan" then builds the preview with sections and daily goals (the only step of this flow that may call the AI), followed by the usual Create plan.
- Every plan's playlist has at most 300 videos (one setting); a larger playlist is refused with its video count and the limit.
- Time a day is entered as hours and minutes ("1 h 30 min", from 10 min to 10 h) on both the search form and the link card, and shown that way everywhere; it is stored as minutes.
- After the 7th of the day's 10 searches the page says how many are left; at the limit it points to pasting a link.
- Splits the playlist into named sections and daily goals sized to the available time.
- On the preview the student can leave out sections ("Sections to include", with Select all and Clear all). Ticking is instant: the totals, days needed, whether it fits and the quick fixes are worked out in the browser. The day-by-day plan is rebuilt on the server only by "Update my plan" or "Start this plan", which needs at least one section.
- The preview has one "Your pace" box. It shows the student's own request ("You asked for 30 days at 1 h 30 min a day") with "Reset to my original numbers" once anything differs. If those numbers do not fit, it says so and offers two cards side by side (stacked on a phone): "For 30 days at 3 h 50 min a day" (same days, time a day raised to what fits) and "For 82 days at 1 h 30 min a day" (same time, days raised). Below them, Days and Time a day (hours and minutes) can be typed: the field typed in stays as typed and the other follows, marked "adjusts automatically"; time is rounded up to 5 minutes. A line gives the result with its finishing date. Worked out in the browser with the planner's own count; no server or AI call while typing. When the numbers fit, the box says "This plan fits your time" calmly and the fields stay. Out-of-range values get a message and Start is disabled until fixed. The sections and day-by-day lists say "Out of date" until "Update my plan" is pressed.
- Re-balances the plan when the student edits days or falls behind.

### 6.2 Learning Hub with notes under the video (P0)

- Stacked layout: embedded YouTube player in the top half, rich-text notes editor in the bottom half, with a draggable divider and a collapsible notes panel. The wide editor below the video is easier to type in, and the same stack works on phones.
- Notes are saved per video, grouped by subject and section, with autosave.
- **Timestamped notes:** one click inserts the current video time; clicking a timestamp jumps the player to that moment.
- Course sidebar shows sections, days and completion ticks.
- Notes can be searched and exported (Markdown and PDF in P1).
- Notes can reference other notes in the same subject, so students can link ideas across videos (P1).

### 6.3 Learning Streak Calendar (P0)

- Monthly calendar for each plan showing studied, rest (automatic), freeze (automatic), missed, paused and upcoming days, and the current day.
- A day counts as a streak day when the student completes at least one video. Quizzes do not count yet.
- Current streak per plan, best streak and total days studied across all plans, the plan day ("Day 12 of 32") and whether the student is on track.
- To avoid punishing real life, missed days are forgiven automatically while there is a streak to protect: one rest day per Monday-Sunday week, then one freeze every 15 days. Both are shared across the student's plans and count towards the streak. Students do not plan or place them.
- Pausing a plan for at least one whole day sets its streak back to 0, but moves its end date.
- Daily email or push reminders (email in MVP, push in phase 2).

### 6.4 AI Quiz (P0)

- Generated from the sections the student has actually completed, not the whole playlist: a quiz opens when every video in a section is done.
- 5 multiple-choice questions, one correct answer each, with a short explanation. Inputs are the section title and the video titles and descriptions only; no student data or notes.
- Written once per playlist section and shared by every student on it; extra quizzes are further variants of the same section.
- Graded on the server; the right answers are shown only after submitting. Retakes are free; passing does not block the next section.
- Only on active plans; paused and finished plans show past results.
- Short answer and flashcards in P1.
- Each question links back to the video and timestamp where the answer is taught.
- Instant scoring with explanations; weak topics are flagged for revision.
- Quiz history and score trends per subject.
- Student notes can be used as an extra source, so the quiz tests what the student wrote down (P1).

### 6.5 Supporting features

| Feature                            | Priority | Notes                                            |
| ---------------------------------- | -------- | ------------------------------------------------ |
| Google and email sign-in           | P0       | Passwordless email link plus Google              |
| Dashboard with all active subjects | P0       | Today's goals across subjects                    |
| Playlist quality signals           | P0       | Length, recency, views, like ratio, channel size |
| Multiple subjects at once          | P1       | Daily goals merged into one view                 |
| Spaced-repetition revision days    | P1       | Auto-added before section quizzes                |
| Progress sharing card              | P2       | Shareable image of the streak                    |
| Study buddy and leaderboards       | P2       | Optional, privacy-first                          |
| Mobile app and PWA reminders       | P2       | See scope section                                |

### 6.6 Free tier (proposal)

Put the free limit on what costs money to run (AI generation), never on what builds the habit (notes, streaks, progress).

| Capability                           | Free                         | Paid (later) |
| ------------------------------------ | ---------------------------- | ------------ |
| Active plans                         | 1 at a time                  | Unlimited    |
| Learning hub, notes, streak calendar | Unlimited                    | Unlimited    |
| Plan re-balancing after missed days  | Unlimited                    | Unlimited    |
| Quizzes (section-end included)       | 3 per week                   | Unlimited    |
| Quizzes built from your own notes    | Not included                 | Included     |

A student is never cut off mid-course: the limit applies to starting a second plan, not to finishing the first. Every quiz a student opens counts towards the 3, section-end quizzes included; retakes are free. Quizzes are cached per playlist section, so most students reuse one already written. These numbers are starting points to tune after the beta.

## 7. How the plan engine works

The engine has three jobs: find candidate playlists, rank them, and turn the chosen one into a schedule.

**Step 1: Discover.** The backend queries the YouTube Data API for playlists matching the subject and level. Results are cached, and a curated seed list of proven playlists per popular subject (ML, DSA, web development, JEE and NEET physics, and so on) is merged in, because search alone returns noisy results and costs more API quota.

**Step 2: Rank.** Each candidate gets a score from measurable signals, with an LLM used only to judge relevance and level fit from titles and descriptions:

- Relevance to the subject and level (LLM-assisted).
- Total duration versus the student's time budget (a 120-hour playlist is a poor fit for 30 days at 1 hour a day).
- Freshness, views, like ratio and channel authority.
- Structure: whether titles follow a clear sequence (Lecture 1, Lecture 2 and so on).

**Step 3: Section.** The LLM reads the ordered video titles, descriptions and chapters, and groups them into 3 to 8 named sections that follow the learning order.

**Step 4: Schedule.** A deterministic algorithm, not the LLM, fills days:

- Daily capacity = the student's daily minutes, multiplied by 0.8 to leave room for pausing and note-taking (a 20% buffer, applied once).
- Every count of days needed (the live estimate, the suggested duration, "fits your time", and both quick fixes) uses the planner's own count, including split videos and catch-up days, so a suggested value always fits. The preview explains: "Days include a 20% buffer each day for pausing and notes, and a catch-up day every 7th day. A video longer than a day's study time is split across days."
- Walk through videos in order and assign them to days without exceeding capacity.
- Do not split a video across days unless it is longer than a day's capacity.
- Insert a quiz slot at each section end and a buffer or revision day every 7th day.
- If the plan does not fit the time (total length greater than total capacity), show the shortfall and offer options: more daily time, a longer duration, or skipping optional sections.

Keeping scheduling deterministic makes plans predictable, testable and cheap to re-run when the student falls behind.

## 8. Technical capacity and tools

A small team can build the MVP on a managed TypeScript stack, using YouTube's official APIs and an LLM API, with no custom infrastructure to run.

&#91;embedded content: system architecture · 3 layers\]

The student's browser talks only to our backend and to the YouTube player; the backend alone holds the API keys for YouTube and the LLM.

**Recommended stack (MVP)**

| Layer                 | Choice                                                             | Why                                                                                                           |
| --------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Frontend              | Next.js (React) with TypeScript, Tailwind CSS, shadcn/ui           | One codebase for pages and API routes; large talent pool; reusable in React Native later                      |
| Video playback        | YouTube IFrame Player API                                          | The compliant way to embed video; exposes current time for timestamped notes and events for progress tracking |
| Notes editor          | Tiptap (rich text)                                                 | Block editing, autosave, custom timestamp nodes                                                               |
| Backend               | Next.js API routes plus a Node worker (BullMQ) for background jobs | Plan generation and syncs run in the background                                                               |
| Database              | PostgreSQL (Supabase)                                              | Relational data fits plans, progress and streaks; row-level security protects user notes                      |
| Auth                  | Supabase Auth (Google and email link)                              | Fast to ship, secure defaults                                                                                 |
| Cache and rate limits | Redis (Upstash)                                                    | Cache YouTube responses and LLM outputs, protect API quota                                                    |
| YouTube data          | YouTube Data API v3 (playlists, playlistItems, videos)             | Official source for titles, durations and stats                                                               |
| AI                    | LLM API (Gemini) with structured JSON outputs                      | Playlist relevance, sectioning, quiz generation, quiz validation                                              |
| Email                 | Resend or Postmark                                                 | Streak reminders and sign-in links                                                                            |
| Analytics and errors  | PostHog, Sentry                                                    | Funnels, retention and bug tracking                                                                           |
| Hosting               | Vercel (web) and Supabase (data)                                   | Zero-ops deploys and preview environments                                                                     |
| Later: mobile         | React Native with Expo                                             | Shares types and API client with the web app                                                                  |

**Data model (main entities)**

| Entity            | Key fields                                                                     |
| ----------------- | ------------------------------------------------------------------------------ |
| User              | id, email, timezone, daily study minutes                                       |
| Plan              | user, subject, level (none for link plans), start date, duration, status, source playlist |
| Section           | plan, name, order                                                              |
| DayGoal           | plan, section, date, list of videos, quiz slot                                 |
| Video             | YouTube video id, title, duration, playlist position                           |
| Progress          | user, video, completed at, watched seconds                                     |
| Note              | user, video, plan, rich-text content, timestamps referenced                    |
| Quiz and Question | section, source videos, question, options, answer, explanation, timestamp link |
| QuizAttempt       | user, quiz, answers, score, taken at                                           |
| StreakDay         | Not used: streaks are worked out from progress and plan status history         |

**AI quiz approach.** For each completed section, the worker gathers the section's video titles, descriptions, chapters, transcript where one is legitimately available, and optionally the student's notes. The LLM returns structured questions with the source video and timestamp. A second pass checks that each question has exactly one defensible answer and is supported by the source text; questions that fail are dropped. Quizzes are cached per section so identical playlists are not regenerated for every student.

## 9. Non-functional requirements, compliance and risks

The biggest risks are dependence on YouTube's API rules and quota, and the reliability of AI-generated quizzes.

**Non-functional requirements**

| Area          | Requirement                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| Performance   | Page load under 2.5s on a mid-range phone over 4G; plan generation under 60s                             |
| Availability  | 99.5% uptime target for MVP                                                                              |
| Security      | HTTPS everywhere, hashed sessions, row-level access so users only see their own notes, encrypted backups |
| Privacy       | Collect only what is needed; allow account and data deletion and notes export                            |
| Accessibility | WCAG 2.1 AA, keyboard navigation, captions via the YouTube player                                        |
| Scalability   | Support 10,000 monthly active users on the MVP stack without re-architecture                             |

**Compliance to verify before launch**

- **YouTube API Services Terms of Service:** video must play through the official embedded player, with no downloading, no ad removal and no re-hosting. Follow the developer policies on data caching and displaying the YouTube branding. The product should link to each video's YouTube page.
- **Student data:** many users will be under 18. Check obligations under India's Digital Personal Data Protection Act, 2023 (including consent for minors) and GDPR if serving the EU. This needs legal review; this document is not legal advice.
- **AI content:** label quizzes as AI-generated and give a "report this question" button.

**Risks and mitigations**

| Risk                                                                                       | Impact                                      | Mitigation                                                                                                                                        |
| ------------------------------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| YouTube API quota exhausted (default is 10,000 units a day; a search call costs 100 units) | Plan generation fails at scale              | Cache aggressively, prefer a curated seed list, minimise search calls, apply early for a quota extension                                          |
| No official access to video transcripts for videos we do not own                           | Quizzes are less accurate                   | Use titles, descriptions, chapters and the student's own notes first; evaluate licensed transcript sources; offer transcript upload as a fallback |
| LLM writes wrong or ambiguous quiz questions                                               | Students learn incorrect facts, trust drops | Ground questions in source text, have a second model pass validate each question, add a report button, sample-review weekly                       |
| Playlists get deleted or edited                                                            | Plans break mid-way                         | Daily sync job, show a clear notice, offer an automatic replacement video                                                                         |
| Streak pressure causes anxiety or cheating                                                 | Wellbeing and retention harm                | Rest days, streak freeze, and rewards for consistency rather than for volume                                                                      |
| LLM cost grows with users                                                                  | Margin pressure                             | Cache plan and quiz outputs per playlist section, use a smaller model for routine tasks, set per-user daily limits                                |

## 10. Roadmap, team and open questions

The web MVP can reach a closed beta in about 15 weeks, and each phase opens only after its gate is met. Week counts are planning estimates for a small team, to be refined after design.

&#91;embedded content: roadmap · 5 phases, 4 gates\]

Phase 1 (highlighted) is the build; the web MVP is the only part committed in detail.

**Team for phases 0 to 3**

| Role                       | Commitment | Responsibility                                               |
| -------------------------- | ---------- | ------------------------------------------------------------ |
| Full-stack engineer (lead) | Full time  | Backend, plan and quiz engines, YouTube and LLM integrations |
| Frontend engineer          | Full time  | Learning hub, notes editor, calendar, dashboard              |
| Product designer           | Part time  | Flows, visual design, usability tests with students          |
| Product owner              | Part time  | Priorities, playlist curation, student research, metrics     |

**Open questions**

- [ ] Final product name (candidates: LecTrail, Kramik; "Study Platform" is the placeholder), then domain and trademark checks.
- [ ] Which subjects and exams to curate first (suggested: ML, DSA, web development, JEE, NEET)?
- [ ] Paid price points and billing; the free-tier shape is proposed in section 6.6.
- [ ] Minimum age and parental consent approach, after legal review.
- [ ] Transcript source for quizzes: licensed provider, student-supplied, or metadata only for the MVP.
- [ ] Confirm the free-tier limits after measuring AI cost per plan and per quiz in the beta.
