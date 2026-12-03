# Changelog

## 1.1.0 — December 2026

**New design.** Back to five *moments* (the admission tour is now the last one), with the new
screens throughout:
- Home: "Where you left off" and a single list of moments.
- The call: Show chat, starter words with a "Show a full answer" fold, and clear states for
  listening first, recording, checking, didn't catch that, offline and microphone off.
- Feedback cards right under her words, and a leave sheet.
- A folded transcript, a richer summary ("3 of 5 responses correct · first attempt", what went
  well, you improved) and a per-moment progress page.
- Snowflakes and streaks stay.

**Zero-setup runtime.**
- With no `ENTRY_LINK_SECRET`, each deployment makes its own link key, keeps it in the database
  and shows it in the admin console (Settings).
- A short secret is ignored with a warning; it never stops the app from starting.
- With no `DATABASE_URL`, the app starts on SQLite with a loud warning. A configured PostgreSQL
  is retried at startup, never silently replaced.
- `docker compose up` works without a `.env`.

**Voices.** Fathers and "Mr." parents speak with a male voice (`PARENT_VOICE_MALE`, default
`Charon`).

**Reliability and security.**
- Fixed a crash when `EMBED_ORIGINS` / `ALLOWED_ORIGINS` were set but empty, which is
  Compose's default.
- Admin password hashing runs off the event loop, so a sign-in never stalls live practice.
- Streamed request bodies without a length are refused (`411`), so the size limit can't be
  skipped.
- The rate limiter forgets old keys, so its memory stays bounded.
- After a deploy, an open tab reloads once instead of showing an error for removed code chunks.
- Python dependencies are pinned in the image (`backend/constraints.txt`).
- `FORWARDED_ALLOW_IPS` controls which proxies are trusted.
- `/api/health` reports the deployed `release` (the commit on Railway and Render).
- CI smoke-tests the Docker image with zero configuration.

**Sign-in links.**
- Every failed link now says why, in the log, in the admin console (Settings → Buddy's World link key) and
  with `python -m ai_tutor check-link "<link>"`. Expired and badly signed links get honest, different pages.
- `ts` in milliseconds is accepted, and the clock allowance is 2 minutes (`ENTRY_LINK_CLOCK_SKEW_SECONDS`).
- Over plain `http://` on a LAN address (a phone, an emulator, an app WebView), cookies are sent without
  `Secure`. Before, the browser dropped them silently and sign-in failed.
- If a browser refuses the cookie anyway, it gets a clear page instead of "session not available".
- A warning appears (log and console) when a generated key would change on the next deploy.

**Copy.** Sentence case on every screen.

## 1.0.0 — November 2026

The MVP: the 15-day programme, Gemini Live voice and listening, feedback, phrasebook, stories,
groups, snowflakes, certificate and the admin console.
