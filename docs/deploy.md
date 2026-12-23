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

## 8. Weekly encrypted backup (chosen: option 1)

The workflow is **not built yet**; these are the steps you do first. Rules: a dedicated
read-only database role (never the main `postgres` password), encryption with an `age` public
key kept in the repo while only you hold the private key, 4 weeks retention, no dump ever in
git, and a restore test into a throwaway project.

Checked on the hosted project on 2026-12-23 (read-only query): `postgres` has CREATEROLE and
BYPASSRLS, is an admin member of `pg_read_all_data`, and can grant `SELECT` on `auth.users`. So
the role below can be created from the SQL editor. Supabase's docs do not state this directly,
so the step 8.1 checks confirm it.

### 8.1 Create the read-only backup role

1. Make a long random password (for example 40 characters from your password manager, letters
   and digits only, so it needs no URL encoding). Keep it in your password manager.
2. Supabase → **SQL Editor**, run (paste the password where shown; do not save this snippet):

   ```sql
   create role backup_reader with login password '<the password>'
     bypassrls          -- reads every row; row-level security would otherwise hide them
     nocreatedb nocreaterole noreplication
     connection limit 2;
   grant pg_read_all_data to backup_reader;           -- SELECT on every table, no writes
   alter role backup_reader set default_transaction_read_only = on;
   alter role backup_reader set statement_timeout = '15min';
   ```

3. Check it (all should be as shown):

   ```sql
   select has_table_privilege('backup_reader', 'public.notes', 'select')   as reads_notes,      -- true
          has_table_privilege('backup_reader', 'auth.users', 'select')     as reads_users,      -- true
          has_table_privilege('backup_reader', 'public.notes', 'insert')   as writes_notes,     -- false
          has_table_privilege('backup_reader', 'public.notes', 'delete')   as deletes_notes,    -- false
          (select rolbypassrls from pg_roles where rolname = 'backup_reader') as bypasses_rls; -- true
   ```

4. Supabase → **Connect** → **Session pooler** (port 5432; GitHub's runners have IPv4 only, and the
   direct connection is IPv6 on the free plan). Copy that connection string and change the user
   from `postgres.<project-ref>` to `backup_reader.<project-ref>` and the password to the new one.
   Add `?sslmode=require` at the end. Do not use the transaction pooler (port 6543).
5. GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**:
   name `BACKUP_DATABASE_URL`, value the string from step 4.

To revoke it at any time: `drop role backup_reader;` (and delete the secret). If the secret may
have leaked: `alter role backup_reader with password '<new>';` and update the secret.

### 8.2 Create the encryption keys (on your own computer)

1. Install age: `winget install FiloSottile.age` (Windows) or see https://github.com/FiloSottile/age.
2. Make the key pair, outside the repository folder:

   ```
   age-keygen -o study-platform-backup.key
   ```

   It prints `Public key: age1...`. The file holds the **private** key.
3. Keep the private key file **only** in your password manager (as an attachment) and one
   offline copy (for example a USB stick kept at home). Never put it in the repository, in a
   GitHub secret, in Vercel, or in a chat. Without it no backup can be opened, by anyone
   including you.
4. Send me only the public key line (`age1...`). The workflow will keep it in
   `backup/age-recipient.txt`; a public key cannot decrypt anything.

### 8.3 What the workflow will do (after your go)

- Weekly (and on demand), on a GitHub runner: install the PostgreSQL 17 client, run `pg_dump`
  as `backup_reader` for the `public` and `private` schemas (schema and data) and the data of
  `auth.users` and `auth.identities` only. Sessions, refresh tokens, one-time tokens and the
  auth audit log are left out.
- Pipe the dump straight into `age -r <public key>`, so the unencrypted dump only ever exists in
  the runner's memory stream, never on disk and never in the log.
- Upload the encrypted file as a workflow artifact with `retention-days: 28` (4 weeks). The
  repository's `.gitignore` will also block `*.sql`, `*.dump` and `*.age` files.
- Print only the file size and success or failure.

Notes:
- In a **public** repository, any signed-in GitHub user can download workflow artifacts. They
  are encrypted, but a private repository is safer; check the repository's visibility.
- A student's account deletion disappears from the backups within 4 weeks; say so in the privacy
  notice.

### 8.4 Restore test into a throwaway project (do once after the first backup, then every few months)

1. Supabase → **New project** (free), for example "restore-test", any region. Note its database password.
2. Apply the schema: from the repository, `pnpm exec supabase link --project-ref <test-ref>`, then
   `pnpm db:migrate`. **Re-link to the real project afterwards**
   (`pnpm exec supabase link --project-ref vylcwwqxpxlserhdbgbr`).
3. Download the newest artifact (GitHub → Actions → the backup run → Artifacts) and decrypt it on
   your computer: `age -d -i study-platform-backup.key -o restore.sql backup.sql.age`
   (keep `restore.sql` outside the repository).
4. Load the data into the test project, with triggers off during the load:

   ```
   psql "<test project session-pooler string>" --single-transaction -v ON_ERROR_STOP=1 \
     -c "set session_replication_role = replica" -f restore.sql
   ```

5. Check row counts against the real project (SQL editor on both):
   `select (select count(*) from auth.users) users, (select count(*) from public.plans) plans, (select count(*) from public.notes) notes;`
6. **Delete the test project** (Project Settings → General → Delete project) and delete
   `restore.sql` and the downloaded file. Record the date and result in `docs/decisions.md`.
