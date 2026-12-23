# Deploying to Vercel (Hobby) with the hosted Supabase project

The steps you do yourself, in order. Nothing here needs a key to be pasted anywhere except
Vercel's Environment Variables page. Never paste a key into a chat, an issue, a commit or a URL.

> Vercel's Hobby plan is for personal, non-commercial use. Move to Pro before the app earns money.

## 1. Before you start

- `main` has the branch you want to deploy merged, and `pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass.
- All migrations are applied to the hosted project (`pnpm db:migrate --dry-run` lists nothing).
- You have, from your own `.env.local` or the providers' dashboards: the Gemini key, the YouTube key,
  the Supabase URL, the anon key and the service role key.

## 2. Create the Vercel project

1. vercel.com → **Add New… → Project** → **Import** the GitHub repository.
2. **Framework Preset:** Next.js (detected). **Root Directory:** leave as `./`.
3. **Build and Output Settings:** leave the defaults. Vercel detects pnpm from `pnpm-lock.yaml`
   and runs `pnpm install` and `next build`.
4. Open **Environment Variables** on the same screen (or later: Project → **Settings →
   Environment Variables**) and add the variables in section 3. Then press **Deploy**.
5. After the first deploy: **Settings → Functions → Function Region** → choose **Tokyo, Japan
   (hnd1)**, the region closest to the Supabase project (ap-northeast-1), then redeploy. Every page
   talks to the database several times, so this matters for speed.
6. **Settings → General → Node.js Version:** leave the default (a current LTS).
7. Note the address Vercel gives the site, for example `https://<project>.vercel.app`. Sections
   4 to 6 call it `<site>`.

## 3. Environment variables

Add each one for **Production**. Add them for **Preview** too only if you want preview
deployments to work (they would use the same database). Tick **Sensitive** for every server-only
secret, so nobody can read the value back in the dashboard.

| Name | Value from | Browser can see it? | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL | Yes (public by design) | Where the database and sign-in live |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API Keys → `anon` / publishable key | Yes (public by design; row-level security protects the data) | Signed-in student's own access |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → `service_role` / secret key | **No, server only. Sensitive.** | The four server-only files in CLAUDE.md (catalogue, quiz catalogue, search cache, 402 refund) |
| `AI_PROVIDER` | `gemini` | No | Which AI provider to use |
| `GEMINI_API_KEY` | Google AI Studio → API keys (a key on a **paid** project before real students; see `docs/ai-budget.md`) | **No, server only. Sensitive.** | Plans and quizzes |
| `GEMINI_MODEL` | The model name you use locally (currently `gemini-3.1-flash-lite`; check AI Studio) | No | Which Gemini model |
| `YOUTUBE_API_KEY` | Google Cloud → APIs & Services → Credentials (see section 6) | **No, server only. Sensitive.** | Playlist search and details |

Leave out `ANTHROPIC_*` (only if `AI_PROVIDER=claude`) and the "Not used yet" names in
`.env.example`. Never add `NODE_ENV`; Vercel sets it. Never give a secret a `NEXT_PUBLIC_` name:
that would put it in the JavaScript every visitor downloads.

After changing a variable, redeploy (Deployments → ⋯ → **Redeploy**); running deployments keep the old values.

## 4. Supabase Auth settings for the new address

Supabase → **Authentication → URL Configuration**:

1. **Site URL:** `https://<site>` (the production address, no trailing slash).
2. **Redirect URLs:** add `https://<site>/auth/callback`. Keep `http://localhost:3000/auth/callback`
   for local development. The app builds the callback from the address the student is on, and
   Supabase refuses any address not on this list.
3. Only if you want sign-in on preview deployments: also add
   `https://<project>-*-<your-vercel-team>.vercel.app/auth/callback` (Vercel's preview pattern;
   check the exact form in a preview's address). Otherwise sign in on production only.
4. If you later add a custom domain, add its `/auth/callback` too and change the Site URL.

**Google sign-in:** the Google Cloud OAuth client's *Authorized redirect URI* is Supabase's own
callback (`https://<project-ref>.supabase.co/auth/v1/callback`), so it does **not** change. In
Google Cloud → APIs & Services → **OAuth consent screen**, add `<site>`'s domain to *Authorized
domains* if Google asks, and set the app's home page and privacy policy links before you publish
the consent screen to real users.

**Email links:** Supabase's built-in email sender is for testing only (very low hourly limit,
and it may send only to your project team's addresses). Before inviting students, set up custom
SMTP (Authentication → Emails → SMTP settings; Resend is planned in CLAUDE.md).

## 5. Keep-alive (Supabase free plan)

The free plan pauses a project after a week without activity. `.github/workflows/keep-alive.yml`
calls `https://<site>/api/health` every 3 days; that route makes one trivial database read and
answers only `{"status":"ok"}` or `{"status":"unavailable"}`.

1. GitHub → the repository → **Settings → Secrets and variables → Actions → New repository secret**.
2. Name: `HEALTH_URL`. Value: `https://<site>/api/health`.
3. **Actions → Keep Supabase awake → Run workflow** once, and check that it passes.

GitHub turns off scheduled workflows in a repository with no activity for 60 days, and emails
you first; re-enable it from the Actions tab if that happens.

## 6. Google Cloud settings for the keys

**YouTube Data API key** (Google Cloud → APIs & Services → Credentials → the key):

- **API restrictions:** *Restrict key* → **YouTube Data API v3** only.
- **Application restrictions:** *None*. The key is used only from Vercel's servers, whose
  addresses change, so IP restrictions would break it; *Websites* restrictions do not apply to
  server calls. The key never reaches the browser.
- **Quotas:** APIs & Services → YouTube Data API v3 → Quotas: the default is 10,000 units a day.
  The app caps searches at 80 a day (`docs/ai-budget.md`).

**Gemini key** (Google AI Studio / Google Cloud project that owns it):

- Restrict it to the **Generative Language API** in Google Cloud → Credentials.
- Set the **billing budget alert at about $16** (`docs/ai-budget.md`).
- Free-tier keys are for development only (CLAUDE.md).

If a key is ever exposed: create a new one, update it in Vercel, redeploy, then delete the old one.

## 7. Smoke test on the live site

Use a test account, not a student's.

1. `https://<site>/api/health` shows `{"status":"ok"}`.
2. `https://<site>/robots.txt` shows `Disallow: /`.
3. `https://<site>/dashboard` while signed out goes to the sign-in page.
4. `https://<site>/no-such-page` shows "Page not found".
5. Sign in with an email link: the email arrives, the link opens `<site>/auth/callback` and lands
   on the dashboard or the new-plan page. Sign out, then sign in with Google.
6. Create a plan: suggestions appear (YouTube and Gemini keys work), save it.
7. Open a video in the hub: it plays, and the YouTube link opens youtube.com. Write a note with a
   timestamp, reload: the note is saved. Mark the video complete.
8. Open the streak calendar: today shows as studied.
9. Finish a short section and take its quiz; see the results; report a question.
10. Pause and resume the plan.
11. In the browser's developer tools (Console), no "Refused to load" or "Content Security Policy" messages on the pages above.
12. Check the response headers of any page (Network tab): `Content-Security-Policy`,
    `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, `X-Robots-Tag`.
13. On a phone, the hub and the dashboard fit the screen.
14. Vercel → the project → **Logs**: no errors, and no emails, note text or keys in any line.

## Backups

Not set up yet: the free plan has no backups. See the options proposed in the step 8 review;
nothing is built until you choose. Never commit a database dump to git.
