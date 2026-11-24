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

Login settings for the live site (code length, allowed web addresses) are changed in the Supabase dashboard, not through code. The local-only settings file `supabase/config.toml` is never sent to the live project.

## CI is red: what to do

CI ("continuous integration") is a robot that runs every test on each pull request. A green tick means the tests passed. A red cross means something is broken.

- **Do not merge a pull request while CI is red.** GitHub should block it anyway.
- Ask Claude to look at it. Say "CI is red on this pull request" and paste the link.
- A red mark on a pull request that touches the phone app can come from the slower `mobile-e2e` check. Tell Claude about it too.
- If a check failed for no clear reason, GitHub's **Re-run jobs** button (on the failed run) is worth one try. If it fails twice, ask Claude.

## Running tests on your own computer

Tests need the local database, which runs inside **Docker Desktop**. Make sure Docker Desktop is open and shows "running" before you (or Claude) run `pnpm db:start` or any test that mentions the database. If tests fail with a "cannot connect to Docker" message, this is almost always the reason.
