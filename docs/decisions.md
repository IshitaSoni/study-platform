# Decisions

| Date | Decision | Reason |
| --- | --- | --- |
| 2026-12-02 | Sign-in uses Supabase Auth with the PKCE code flow and `/auth/callback`. | Server-side flow. An email link must be opened in the browser that requested it. |
| 2026-12-02 | Pages and server actions verify the user with `getUser()`; the proxy only refreshes the session with `getClaims()`. | `getUser()` confirms the session with Supabase on every protected request. |
| 2026-12-02 | Sign out ends the session in the current browser only. | Signing out on a shared computer should not sign a student out of their own phone. |
| 2026-12-02 | The server Supabase client calls `connection()` before anything else; pages read the user inside `<Suspense>`. | Supabase reads the clock, which Cache Components forbids during prerendering, including runtime prerendering where `cookies()` already resolves. |
| 2026-12-04 | Added the core-logic pack. Changed its YouTube client to send the key in a header and to skip repeated videos. | CLAUDE.md forbids keys in URLs; the scheduler rejects a repeated video. |
