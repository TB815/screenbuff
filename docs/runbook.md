# Screenbuff runbook

Plain-English steps for running the app day to day. If a step is unclear, ask Claude.

## The website broke after an update: roll it back

Vercel is the service that hosts the website. Every update is kept, so you can go back.

1. Open the Vercel dashboard, then the `screenbuff` project, then **Deployments**.
2. Find the last deployment that worked (look for one marked "Ready" from before the problem).
3. Click the three dots on it and choose **Promote to Production** (also called **Instant Rollback**).

The old version is live within seconds. Nothing is deleted. After that, ask Claude to find and fix the problem.

Rolling back the website does **not** undo database changes. If the problem came from a database change, tell Claude before doing anything else.

## Where to see errors

**Sentry** collects crash and error reports. Sign in, choose the `screenbuff` organization, then:

- `screenbuff-web` for the website
- `screenbuff-mobile` for the phone app

Each issue shows what went wrong and how many people hit it. Personal data (emails, names) is stripped before reports are sent.

## Where to see usage

**PostHog** shows how people use the app: visits, sign-ups and which screens they open. Sign in to PostHog and open the Screenbuff project.

## How a database change goes live

The database holds users and (later) logs and lists. Changes to its shape are written as small files called migrations, in `supabase/migrations`. They never go live by hand:

1. Claude writes the migration file and opens a pull request (a proposed change, reviewed before it joins the main code).
2. CI (see below) checks it automatically.
3. When CI is green, the pull request is merged into `main`.
4. A second automatic job, `deploy-db`, then applies the new migrations to the live database. It runs only after CI passes on `main`.

To see whether it worked, open the repository on GitHub, click **Actions**, and look for `deploy-db`. A green tick means done.

Login settings for the live site (code length, allowed web addresses) are changed in the Supabase dashboard, not through code. The local-only settings file `supabase/config.toml` is never sent to the live project, with one exception: when `deploy-db` ships the Edge Functions (below), it reads each function's `verify_jwt` line from that file.

## The movie and TV catalog

Screenbuff keeps its own copy of the movie and TV catalog (titles, shows, seasons, episodes, people, streaming services) in the database. The data comes from **TMDB** (The Movie Database), a catalog that many movie apps rely on. TMDB's rules require a credit wherever its data is shown. It is in the website footer and in the phone app's Account settings. It currently uses a placeholder badge; see the checklist below.

Two things fill the catalog:

- **On demand.** When someone searches, Screenbuff first looks in its own copy. If it finds few good matches, it also asks TMDB and saves what it learns. When someone opens a movie, show or person we haven't fully saved yet, Screenbuff fetches the details from TMDB at that moment and saves them. A saved title counts as fresh for 7 days; after that, the next person to open it triggers a quiet re-fetch. If TMDB can't be reached during a re-fetch, people simply see the version we already have.
- **Nightly.** A job refreshes the lists on the Home page (trending this week, now playing, coming soon, on the air, popular movies, popular shows) and the list of US streaming services. See the next section.

Only two small server programs ever talk to TMDB, so the TMDB key is never in the website or the phone app. They are called Edge Functions, and they run on Supabase (the service that hosts our database):

- `catalog` does search and "fetch this title or person now". The website and phone app call it.
- `catalog-refresh` does the nightly reload of the lists. Only the nightly job may call it, and it refuses anyone who doesn't have the secret password.

Their logic lives in `packages/catalog/src/handlers`; the files in `supabase/functions` only wire it up.

### What the nightly job does

A GitHub job named `catalog-refresh` runs every day at 10:00 UTC (early morning in the US). It asks the `catalog-refresh` function to download the first three pages of each of the six Home lists, plus the movie and TV streaming services, and save them. A list is only replaced when all three of its pages arrived; if one page failed, that list keeps yesterday's version rather than becoming half-empty. TMDB is asked politely, four requests at a time.

To see whether it worked: GitHub, **Actions**, **catalog-refresh**. A green tick means every list and the streaming services were refreshed.

### If the nightly refresh fails

Nothing breaks for people. They keep seeing the previous lists, and searching and opening titles still work. Home just stops getting fresh lists until the job succeeds.

1. Open GitHub, **Actions**, **catalog-refresh**, and click the red run to read the message at the bottom.
2. Run it again by hand: on that page click **Run workflow**. (Or ask Claude to run `gh workflow run catalog-refresh.yml`.) A short TMDB outage is a common cause, and a rerun a bit later fixes it.
3. Read the message:
   - `unauthorized` (401): the secret password is missing in GitHub, or Supabase hasn't received it yet. Check `CATALOG_CRON_SECRET` is saved in GitHub, then rerun `deploy-db` (it copies the secrets to Supabase).
   - `tmdb_unavailable` (503): the TMDB key isn't set, or isn't working. Check `TMDB_READ_ACCESS_TOKEN` is saved in GitHub, then rerun `deploy-db`. If it still fails, ask Claude.
   - 502 with names listed under `failed`: TMDB didn't answer for those lists. Rerun later. Lists that did arrive were saved.
4. If it fails several nights in a row, ask Claude.

### What "TMDB unavailable" means for people

If TMDB can't be reached, everything Screenbuff already saved still works. The only thing that fails is opening a movie, show or person we have never saved before (for example, an obscure title someone found in search). They see "We couldn't load this right now. Try again in a minute." with a **Try again** button. Each request to TMDB gives up after 8 seconds, so a slow TMDB shows up as this message rather than a page that hangs. A title we already saved is never blocked by a TMDB outage, even if its saved copy is older than 7 days.

### Edge Functions

The two functions above are deployed automatically: `deploy-db` ships both right after the database changes, so a green `deploy-db` means both are live. Their two secrets (`TMDB_READ_ACCESS_TOKEN` and `CATALOG_CRON_SECRET`) are kept in one place, GitHub's repository secrets (Settings → Secrets and variables → Actions), never in the code. Every `deploy-db` run copies them into Supabase, and the nightly job uses `CATALOG_CRON_SECRET` to call `catalog-refresh`. To change one, update it in GitHub and rerun `deploy-db`. If anything about them looks wrong, ask Claude.

#### For Claude / developers

- **Shared code:** each function has its own `deno.json` that points `@screenbuff/catalog` at `packages/catalog/src/index.ts`. We tested (2026-11-25, Supabase CLI 3.2.0) that both `supabase start` and `supabase functions serve` follow it: the CLI mounts each file the function imports. No copy step (`build:functions`) is needed. Quirk: a brand-new file under `packages/catalog/src` is only picked up after restarting the local functions (`supabase stop` and `supabase start`, or restarting `functions serve`).
- **Access rules:** `deploy-db` reads each function's `verify_jwt` line from `supabase/config.toml`, and both are off. `catalog` is open to anyone with the public app key: that key is in every copy of the website and app anyway, the function does nothing person-specific, and Supabase's new-style publishable keys aren't the JWTs `verify_jwt` checks, so leaving it on would turn signed-out callers away with 401. `catalog-refresh` checks its own `x-cron-secret` header instead.
- **Local token:** the TMDB token lives in `supabase/functions/.env` (never committed). Without it, `catalog` still works from what's already in the database (that's how CI and the automated tests run it), but `catalog-refresh` answers `tmdb_unavailable` (503) even with the right secret, because it has nothing to download from.

### Before piece 2 goes live

These steps are not done yet. They change the live service, so they wait for Tyler's go-ahead. Claude does them; nothing needs copying by hand. Steps 1 to 5 change the live service; steps 6 and 7 do not (they are a logo swap and a TMDB account decision).

1. Save the GitHub secret `TMDB_READ_ACCESS_TOKEN` (the TMDB key).
2. Save the GitHub secret `CATALOG_CRON_SECRET` (a long random password). `deploy-db` copies both into Supabase.
3. Merge, then check that `deploy-db` is green (database changes, secrets copied, both functions).
4. Run `catalog-refresh` once by hand and check it is green and the six Home lists appear.
5. Do a live check on https://screenbuff.vercel.app: search a misspelled title, open it, rate it, pick a Top 5, and see it in Best Episodes. Delete the test log afterwards.
6. Swap in the official TMDB logo (it is a placeholder badge for now).
7. Get TMDB's commercial plan before the public launch.

## CI is red: what to do

CI ("continuous integration") is a robot that runs every test on each pull request. A green tick means the tests passed. A red cross means something is broken.

- **Do not merge a pull request while CI is red.** GitHub should block it anyway.
- Ask Claude to look at it. Say "CI is red on this pull request" and paste the link.
- A red mark on a pull request that touches the phone app can come from the slower `mobile-e2e` check. Tell Claude about it too.
- If a check failed for no clear reason, GitHub's **Re-run jobs** button (on the failed run) is worth one try. If it fails twice, ask Claude.

## Running tests on your own computer

Tests need the local database, which runs inside **Docker Desktop**. Make sure Docker Desktop is open and shows "running" before you (or Claude) run `pnpm db:start` or any test that mentions the database. If tests fail with a "cannot connect to Docker" message, this is almost always the reason.

## Going live checklist

Do these once, before real people sign up. Each one is a setting in a dashboard, not code. Tick them off in order.

### 1. Sign-in emails (Supabase)

Supabase's built-in email is only for testing: it sends only to members of the Supabase project team, and only a few emails per hour. Its standard email templates also contain a link, not the 6-digit code the app asks for. So:

1. Set up custom SMTP with **Resend** (Supabase dashboard → **Authentication** → **Emails** → **SMTP Settings**). Resend gives you the host, port, user and password to paste in.
2. Open `supabase/templates/sign_in_code.html` in this repository and paste its contents into **both** hosted templates, **"Confirm signup"** and **"Magic Link"**. Set the subject of both to `Your sign-in code`.
3. Under **Authentication** → **Sign In / Providers** → **Email**: set the OTP (code) length to **6** and the expiry to **600** seconds (10 minutes).
4. Check the hosted email rate limits (**Authentication** → **Rate Limits**) are high enough for launch day.
5. Sign up with a real email address on the live site and check the email shows a 6-digit code.

### 2. Website settings (Vercel)

1. Add the environment variables for **Production** and **Preview** using the names in `apps/web/.env.example` (the ones starting `NEXT_PUBLIC_`), not the unprefixed names in the root `.env.example`.
2. Never add `SUPABASE_SERVICE_ROLE_KEY` to Vercel. The website doesn't need it, and it can read and change everything.
3. Add `ENABLE_EXPERIMENTAL_COREPACK=1`, so Vercel uses the same pnpm version as this repository.
4. Turn on "require checks to pass before production" for the `ci` check, so a red build never goes live.
5. Run `deploy-db` once (GitHub → **Actions** → `deploy-db`) before the first production deploy, so the live database has its tables before the website needs them.
6. Keep every migration backward-compatible: the old website keeps running for a few minutes while the new database change is applied, and after a rollback it runs against the new database. Add columns and tables first; remove old ones only in a later update. Claude handles this, but say "remember the going-live rule" if in doubt.

### 3. Privacy settings (Sentry and PostHog)

1. **Sentry**, in **both** projects (`screenbuff-web` and `screenbuff-mobile`): **Settings** → **Security & Privacy**: turn on **"Prevent Storing of IP Addresses"** and **server-side data scrubbing** ("Data Scrubber" and "Use Default Scrubbers").
2. **PostHog**: **Project settings** → turn on **"Discard client IP data"**.

The app already strips personal data before sending; these settings are a second safety net.

### 4. Phone builds (Sentry upload)

`SENTRY_DISABLE_AUTO_UPLOAD` is set in `apps/mobile/eas.json` (every build profile) and in `.github/workflows/mobile-e2e.yml`, because there is no `SENTRY_AUTH_TOKEN` yet. Once that token is added as an EAS environment variable and a GitHub secret, ask Claude to remove both, so phone error reports show readable code.

### Which checks you have to wait for

Only **`ci`** (about 4 minutes) has to be green before you approve a change. **`mobile-e2e`**, the phone-app test, is slow (10–30 minutes), so it runs alongside but doesn't hold up approvals. If it's red, Claude fixes it separately. When you turn on GitHub's branch protection, require only `ci`.

### 5. Before going public

Both `ci` and `mobile-e2e` must have run green at least once (GitHub → **Actions**). If `mobile-e2e` has never run, open a pull request that touches `apps/mobile` to start it.
