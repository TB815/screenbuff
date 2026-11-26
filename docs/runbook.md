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

## Edge Functions (short note; fuller section to come)

Two small server programs run on Supabase and are the only code that talks to TMDB or writes the movie/TV catalog: `catalog` (search and "fetch this title now", called by the apps) and `catalog-refresh` (reloads the home-page lists and streaming services, called every night at 10:00 UTC by the `catalog-refresh` GitHub job). Their logic lives in `packages/catalog/src/handlers`; the files in `supabase/functions` only wire it up.

- **How the shared code gets in:** each function has its own `deno.json` that points `@screenbuff/catalog` at `packages/catalog/src/index.ts`. We tested (2026-11-25, Supabase CLI 3.2.0) that both `supabase start` and `supabase functions serve` follow it: the CLI mounts each file the function imports. No copy step (`build:functions`) is needed. One quirk: a brand-new file under `packages/catalog/src` is only picked up after restarting the local functions (`supabase stop` and `supabase start`, or restarting `functions serve`).
- **Going live:** `deploy-db` deploys both functions after the database migrations.
- **Secrets (kept in GitHub, not in the code):** `TMDB_READ_ACCESS_TOKEN` and `CATALOG_CRON_SECRET` are GitHub repository secrets. Every `deploy-db` run copies them into Supabase, and the nightly job uses `CATALOG_CRON_SECRET` to call `catalog-refresh`. To change one, update it in GitHub and rerun `deploy-db`. Locally the TMDB token lives in `supabase/functions/.env` (never committed). Without a token, `catalog` works from what's already in the database (that's how CI and the automated tests run it), and `catalog-refresh` answers 503.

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
