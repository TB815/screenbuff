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

The two functions above are deployed automatically: `deploy-db` ships both right after the database changes, so a green `deploy-db` means both are live. Their secrets (`TMDB_READ_ACCESS_TOKEN`, `CATALOG_CRON_SECRET`, the optional `OPENAI_API_KEY` used by recommendations and the automatic checks, and the optional `ANTHROPIC_API_KEY` used only by the automatic checks) are kept in one place, GitHub's repository secrets (Settings → Secrets and variables → Actions), never in the code. Every `deploy-db` run copies them into Supabase, and the nightly job uses `CATALOG_CRON_SECRET` to call `catalog-refresh`. To change one, update it in GitHub and rerun `deploy-db`. If anything about them looks wrong, ask Claude.

#### For Claude / developers

- **Shared code:** each function has its own `deno.json` that points `@screenbuff/catalog` at `packages/catalog/src/index.ts`. We tested (2026-11-25, Supabase CLI 3.2.0) that both `supabase start` and `supabase functions serve` follow it: the CLI mounts each file the function imports. No copy step (`build:functions`) is needed. Quirk: a brand-new file under `packages/catalog/src` is only picked up after restarting the local functions (`supabase stop` and `supabase start`, or restarting `functions serve`).
- **Access rules:** `deploy-db` reads each function's `verify_jwt` line from `supabase/config.toml`, and both are off. `catalog` is open to anyone with the public app key: that key is in every copy of the website and app anyway, the function does nothing person-specific, and Supabase's new-style publishable keys aren't the JWTs `verify_jwt` checks, so leaving it on would turn signed-out callers away with 401. `catalog-refresh` checks its own `x-cron-secret` header instead.
- **Local token:** the TMDB token lives in `supabase/functions/.env` (never committed). Without it, `catalog` still works from what's already in the database (that's how CI and the automated tests run it), but `catalog-refresh` answers `tmdb_unavailable` (503) even with the right secret, because it has nothing to download from.

## Privacy and follows

People can follow each other. Every account is either **public** (the default) or **private**.

### What a private account hides

A private account's activity is visible only to the person themselves and to people they have approved. Everyone else, including people who aren't signed in, sees the name, picture and @username, and nothing else. Hidden from them:

- reviews, the diary, ratings shown on the profile, and Top 5s
- lists, the watchlist, and likes
- the follower and following lists, and their counts (shown as zero to people who can't see the account)
- the account in the friends feed
- comments they wrote on other people's reviews and lists (approved followers, and the owner of that review or list, can still see them)

The rule is the same on the website, on the phone and inside the database, so a screen can't forget to apply it.

### Follow requests

- Following a **public** account takes effect straight away.
- Following a **private** account sends a **request**. The person sees it and can approve or decline it. Until then the requester sees nothing extra and the button reads "Requested". The requester can cancel the request.
- The person can also remove someone who already follows them.

### When a private account turns public

Every waiting request is approved automatically, since there is nothing left to approve. Everyone who already followed them keeps following. Turning an account **private** again does not remove the people already following; they stay approved.

### Things worth knowing

- **Follower totals include private followers.** If a private account follows someone public, it is counted in that person's total, even though the public can't see who it is.
- **You always see the comments and likes on your own reviews and lists**, even from private accounts you haven't approved. Otherwise a comment could be left on your review that you could never read or remove.
- **Private accounts' ratings still count, anonymously.** They go into community scores and Best Episodes as plain numbers, with no name attached. That is part of the design; it is not a leak.
- **@mentions** only notify someone who is allowed to see what you are pointing at, so a mention can never reveal a private account's reviews or lists.

#### For Claude / developers

- **The app hides the bio on a private profile, but the database doesn't.** `profiles_select_all` lets anyone read the profile row, so never put anything secret there.
- **One rule, in one place:** `public.can_see_user(owner)` in the database. It is true when the viewer is the owner, the owner is public, or the viewer has an `accepted` row in `follows` for the owner. It is false for a missing profile. A `pending` request counts as nothing.
- `can_see_user` is a thin wrapper over `public.can_user_see_user(viewer, owner)` (added in `20261204000000_comments_notifications.sql`). The helper takes any viewer, so notification triggers can check whether the person being @mentioned could see the target. It is internal only: not callable by `anon` or `authenticated`. Before that migration the body lived directly in `can_see_user` (`20261201000000_follows.sql`). There is still exactly one rule, so change it only in `can_user_see_user`.
- Every row-level policy for follows, review likes, Top 5s, the watchlist, lists, list entries, comments and likes goes through `can_see_user`. The deliberate exceptions are the "owner sees every comment and like on their own review or list" branches in the comments, `review_likes` and `list_likes` policies (`20261204000000_comments_notifications.sql`).
- `follow_counts` returns zeros when the viewer can't see the person, but otherwise counts every `accepted` row, so private followers are in the total.
- The `profiles_accept_pending_on_public` trigger accepts waiting requests when `is_private` goes from true to false. `follow_user` share-locks the profile so a request can't slip in during that switch.
- The web and phone share the follow and profile logic in `packages/db` (`social.ts`, `profile-access.ts`). The `canSee` flag there only decides what to draw; the database still enforces the rule.
- New table or function that exposes a person's activity? Use `can_see_user(<owner column>)` in its policy. Don't write a fresh `is_private` check.

## Profiles and usernames

People edit their name and bio in **Settings, Edit profile** (or the **Edit profile** button on their own profile). The usual safety rules apply: limited and suspended accounts can't change them, and new accounts can't put links in their bio. There are no profile pictures yet; they come with the automatic image checks (piece 5 part 2).

**Changing a username:**

- Allowed once every 30 days. The username picked at sign-up, or after a moderator removed a profile, doesn't count.
- The old name is held for its owner for 30 days. Nobody else can take it, `/u/oldname` forwards to the new profile (website and phone), and the owner can switch back to it.
- After 30 days the old link stops working and the name is free.
- If someone asks for an exception (for example, a username change for safety reasons inside the 30 days), tell Claude: it can be done directly in the database.

#### For Claude / developers

- All rules live in `claim_username` (`20261214000000_profile_editing.sql`); `profiles.username_changed_at` is the clock and `username_holds` holds old names (no grants). `username_redirect(name)` is the public lookup, and never points to someone `person_unavailable`.

## Import and export (piece 4)

Piece 4 lets people bring their history over from Letterboxd, IMDb and Trakt, and download their own data (plan: `docs/superpowers/plans/2026-12-09-import-export.md`). It went live on 2026-12-10: the backend pull request (#13), then `deploy-db`, then the screens (#14). Its hands-on checks wait for the full app test before launch (step 6 of the going-live checklist below). Serializd shows "Coming soon" on the import screen, because it has no file format to import yet.

### What is new in the database

Four new private tables: `import_jobs` (one row per import), `import_items` (one row per movie or show in the file), `import_title_matches` (which catalog title each one was matched to) and `log_import_refs` (remembers where each imported entry came from, so importing the same file twice never doubles anything). Lists also get a `source` column, so lists an import made stay out of friends' feeds, like imported diary entries do (they still show on the person's profile like their other lists). Only the person and the server can see their import records.

### Secrets: nothing new to add

The `import` function reuses the secret the nightly catalog job already uses, `CATALOG_CRON_SECRET`. It is already saved in GitHub as an Actions secret (from piece 2), and `deploy-db` already copies it into Supabase's function secrets on every run. The `import-worker` workflow reads the same GitHub secret. If `deploy-db` shows the warning "TMDB_READ_ACCESS_TOKEN or CATALOG_CRON_SECRET isn't set in GitHub", fix that first (see the catalog section above), or imports may not work.

One optional setting: `IMPORT_BUDGET_MS`, how long each background round works, in milliseconds. Not set means 100000 (100 seconds); anything from 5000 to 140000 is allowed. Only set it if the big-import check (going-live checklist, step 6) shows errors. To set it: Supabase dashboard, **Edge Functions**, **Secrets**, add `IMPORT_BUDGET_MS` (for example `60000`).

### How an import runs

When someone starts an import, the app nudges the `import` function. It answers at once and keeps working in the background in rounds of about 100 seconds (`IMPORT_BUDGET_MS`), starting the next round by itself until it is done. A big history simply takes several rounds.

If TMDB (the movie database) is down, the titles it was needed for wait and are tried again on later rounds, up to three tries about an hour apart. After that they show under "Help us find these", where the person can pick the title or skip it. An import whose rounds keep breaking off is marked failed after five tries in a row, and the person sees "Something went wrong with this import."

### The `import-worker` safety net

The `import-worker` workflow runs once an hour and nudges the function again. It is only a rescue for an import whose chain of rounds broke (a lost call, a crash). Once an hour is enough for a rescue. When nothing is waiting, it succeeds quietly.

A **stuck import** looks like this: someone's import sits on "running" and the progress stops moving for a long time. In the database that is a row in `import_jobs` in the `running` state whose `locked_until` time is long past. Usually the next hourly run fixes it. To push it right away, go to GitHub, **Actions**, `import-worker`, **Run workflow**. If it is still stuck after that, tell Claude.

The safety net was run by hand on 2026-12-10 and went green: the live `import` function accepted the secret.

## Moderation (piece 5)

Piece 5 part 1 gives people safety tools (report, block, mute, muted words, who can comment, hide a comment on your own post) and gives you the staff screens to deal with reports. Plan: `docs/superpowers/plans/2026-12-10-safety-tools.md`. Part 2 has its own section, "Automatic checks", below.

### Make yourself staff (or remove someone)

Nothing in the app can make a person staff. That is on purpose: it means nobody can trick their way in. You do it once, with one line of SQL.

1. Open the Supabase dashboard, then **SQL Editor**, then **New query**.
2. Paste this line. Replace `TYLERS_USERNAME` with your Screenbuff username (keep the quote marks):

   ```sql
   insert into public.staff (user_id) select id from public.profiles where username = 'TYLERS_USERNAME';
   ```

3. Click **Run**. It should say "Success. 1 row affected". If it says 0 rows, the username has a typo.
4. Reload the app. You should now see a **Moderation** row in Settings, and a **Moderation** link in the website header, each with the number of open cases.

To take staff away from someone, run the matching line:

```sql
delete from public.staff where user_id = (select id from public.profiles where username = 'THEIR_USERNAME');
```

### Your daily routine

1. Open **Moderation**: on the website at `/admin`, or on your phone in **Settings**, then **Moderation**.
2. The **Queue** tab shows one card per reported thing. The most serious ones are at the top (someone at risk first, then something illegal, then the rest), and a thing reported by many people ranks higher.
3. Open a case. Read the content, the reasons and notes, and the author's history (account age, past actions, other open reports). The content shown is a saved copy, so you can still read it if the author edits or deletes it.
4. Choose one:
   - **Dismiss** if it's fine. The case closes and nothing happens to the author.
   - **Remove** to take the content down without punishing the author. If the reason is **Someone may be at risk**, they get a kind notice with the 988 line instead of the one about the guidelines. They get the same kind notice, whatever reason you pick, when the case says **The check thinks someone may be at risk.**
   - When an **Automatic check** says someone may be at risk, there is only **Approve** and **Remove**. That person broke no rule, so no strike is possible. In a case that people reported, the strikes are there, because encouraging self-harm does break the rules.
   - **Warn**, **Limit 7 days**, **Suspend 14 days** or **Ban** to give the author a strike. The screen marks the suggested next step with "suggested", based on strikes in the last 12 months: warning, then limit, then suspend, then ban. You can pick any step. Something illegal can go straight to **Ban**.
   - Tick **Also remove it when adding a strike** to remove the content and add the strike in one tap.
   - Suspend and Ban ask "Yes, suspend" or "Yes, ban" first, so you can't do them by accident.
5. Work down the list until the queue is empty. A few minutes a day is plenty at the start.

### Undo a mistake

Open the **Recent actions** tab. Each action has an **Undo** button. Undo brings back the content and lifts the limit or suspension, and the action stops counting as a strike. Already-undone actions show "Undone".

Two things to know:

- **Remove + strike is two actions.** When you tick **Also remove it when adding a strike**, Recent actions shows two rows: the removal and the strike (warn, limit, suspend or ban). Undo each one on its own. Undoing only the removal brings the content back but leaves the strike counting, and the other way round.
- **A dismissal can't be undone,** so those rows have no Undo button. If you dismissed a report by mistake, ask the person to report it again, or open the content and act on it directly.

### Appeals

Every notice tells people to email `support@screenbuff.app`. If someone writes in and you agree they were treated unfairly, open **Recent actions** and press **Undo** on that action. Reply to them by email to say so. If you don't agree, reply and explain. There is no appeal screen.

### What people see

- **Removed review:** the text goes, the star rating stays. The author can't write that review again on the same log (they see "A moderator removed this review, so it can't be written again."). Undo puts the original back. **Removed comment or list:** hidden from everyone except its author. **Removed profile:** loses its name, bio and username. The person picks a new username next time they open the app, and the old one is kept so nobody can take it.
- **A notice** appears across the top of their home screen the next time they open the app, for example "Your review of Heat was removed because it broke the community guidelines (harassment). If you think we got this wrong, email support@screenbuff.app."
- **Limited (7 days):** they can still log, rate, like and follow, but can't write review text or comments, make or rename lists, or change their name or bio. They see "Your account is limited right now, so you can't post this."
- **Suspended (14 days):** they can't sign in. If they were already signed in, they can't post, follow, report or notify anyone from that moment, even before the app signs them out. The sign-in screen says "This account is suspended. If you think we got this wrong, email support@screenbuff.app." Their profile and everything they made is hidden from everyone. When the 14 days pass, everything comes back by itself.
- **Banned:** the same as suspended, but forever. A banned person can't sign in, so they can't delete their account themselves. If they want it gone, they can email `support@screenbuff.app`; tell Claude and it will be deleted for them. **If they have a supporter membership, cancel it in Stripe first** (see the next point).
- **Suspending or banning a supporter doesn't stop their payments.** They can't sign in, so they can't cancel either. When you ban someone with a Supporter badge, cancel their membership in Stripe the same day. For a suspension, cancel it if they email to ask.
- **Never delete an account by hand** (in the Supabase dashboard, or by asking Claude) before its membership is cancelled in Stripe. Deleting it directly skips the automatic cancellation, and the charges would carry on.
- Other people who open a suspended, banned or blocking person's profile see only "This account isn't available.", so nobody can tell the reasons apart.
- **Reporters stay anonymous.** Only staff can see who reported something.

### Daily limits and new accounts

These stop bots without getting in a normal person's way: 100 comments, 200 follows, 20 new lists and 20 reports a day. Accounts less than 3 days old, or with fewer than 3 logs, get 10 comments a day and can't put links in reviews, comments, their bio or list descriptions ("Links unlock after you've been here a few days.").

### If something is illegal

1. Open the case, choose **Ban** (with **Also remove it when adding a strike** ticked). The banned account is hidden at once.
2. Keep the saved copy. Don't delete the case, and take a screenshot if you want one for your records.
3. Ask the attorney (the same one for the trademark question) how to report it. In the US, child sexual abuse imagery must be reported to NCMEC (the National Center for Missing & Exploited Children) by law. Nobody can upload images yet, so this should not come up for now, but know the rule before you launch.
4. If someone may be in danger right now, call or text 988 or call 911.

### Measuring

The six safety events (`report_sent`, `user_muted`, `muted_word_added`, `comment_hidden`, `mod_action`, `user_blocked`) are listed in `docs/analytics/tracking-plan.md`. None of them carries a username, a muted word or the text of a report.

## Automatic checks (piece 5, part 2)

New text is read by a computer before other people can see it. **Everything in this section is switched off until you turn it on**, one step at a time (see "Switching everything on, in order"). Design: `docs/superpowers/specs/2026-12-19-automatic-checks-design.md`. Plan: `docs/superpowers/plans/2026-12-19-automatic-checks.md`.

What it does:

- **New posts wait a moment.** A new review, comment, list, note, idea, name or bio is visible only to its writer until it passes, usually within seconds. Star ratings show straight away. Posts by staff (you) are never held.
- **The free check reads everything.** It is OpenAI's moderation service, and it costs nothing. Posts that are clearly fine appear. Unclear ones come to your Moderation queue as **Automatic check**, with **Approve** and **Remove**.
- **Claude is an optional, paid extra** with its own switch. It reads unclear posts first, so fewer reach you. It also blurs spoilers people forgot to mark, and adds a note to reports.
- **Unusual ratings.** If many new accounts suddenly push one title's score up or down, their ratings are left out until you decide. For imported ratings you only get an alert.
- **No automatic punishment.** A check can hide a post. Only you can give a strike.
- **A bot check at sign-in** (Cloudflare Turnstile) is separate, with its own switches.

**How to run the commands below:** open the Supabase dashboard, then **SQL Editor**, then **New query**. Paste one box at a time, change nothing except where it says so, and click **Run**.

### See how it's doing

Open **Moderation** (`/admin` on the website; Settings, **Moderation** on the phone). At the top you see how many Claude calls were used today and this month. If posts are waiting too long, it says "Checks are running late. New posts may take longer to appear."

For the switches and limits:

```sql
select enabled, claude_enabled, last_free_ok_at, claude_daily_limit, claude_monthly_limit
from public.check_settings;
```

`enabled` is the main switch and `claude_enabled` is Claude's. `last_free_ok_at` is when the free check last worked. An old time is normal if nobody has posted since.

For the number of posts waiting for a check, and the number waiting for you:

```sql
select count(*) filter (where status in ('pending', 'needs_claude')) as waiting,
       count(*) filter (where status = 'needs_staff') as for_you
from public.content_checks;
```

A timer in Supabase wakes the checks every 10 minutes, in case a post was missed. It also runs while the checks are off; then there is nothing to do. To see that it works, run this in the SQL editor:

```sql
select created, status_code, error_msg from net._http_response order by created desc limit 5;
```

There should be a line for about every 10 minutes, with `202`. The list goes back a few hours. If it is empty, or shows another number, run **deploy-db** in GitHub (**Actions**, **Run workflow**), wait 10 minutes and look again. If that doesn't help, tell Claude the number.

There is a backup too: the job `checks-sweep` (GitHub, **Actions**). GitHub often runs it hours late, so don't rely on it. It stays green while the checks are off, because then there is nothing to do. A green run means the checks answered (`Answer: 202` in its log). A red run means they didn't: run it again with **Run workflow**, and if it fails twice, tell Claude the number after `Answer:`. `404` means the `checks` function isn't there: run **deploy-db** first. (Right after the very first merge, a few red runs are normal, until **deploy-db** is done.) It is free because the repository is public. **If the repository is ever made private, ask Claude to slow it down first**, or it would use up GitHub's free minutes. GitHub can also switch off regular jobs in a public repository after about 60 days without changes. If that happens, open the job and click the button to enable it.

### Turn all the checks on or off

**On.** The first time, follow "Switching everything on, in order" instead.

```sql
update public.check_settings set enabled = true where id returning enabled;
```

It should answer `true`. If the checks were on before, also run the command in step 6 below, so posts written while they were off get read.

**Off.** Do all three:

1. Turn the switch off. It should answer `false`.

   ```sql
   update public.check_settings set enabled = false where id returning enabled;
   ```

2. Show the posts that were still waiting. Run this again and again until it answers `0`:

   ```sql
   select public.checks_release_all_held(500);
   ```

3. Run the "waiting" command above. `waiting` must be `0`. If it isn't, go back to step 2.

If you skip steps 2 and 3, those posts stay hidden from everyone but their writers.

Good to know:

- Posts the checks removed, and posts waiting for you, stay hidden. You can still decide them in Moderation.
- "Unusual ratings" cases stay open, with those ratings left out (imported ones still count), until you decide them.
- From then on new posts are public at once, as before. Reports still work.
- When you switch on again, the free check may read the same words a second time. That costs nothing.

### Turn Claude on or off

**On**, only after step 8 of "Switching everything on, in order". It does nothing unless the main switch is on too.

```sql
update public.check_settings set claude_enabled = true where id returning claude_enabled;
```

**Off**, at any time. It works at once, apart from calls already on their way:

```sql
update public.check_settings set claude_enabled = false where id returning claude_enabled;
```

With Claude off, unclear posts come to you, with one exception: a threat the free check is nearly certain about (a score of 0.98 or more) is hidden at once without a person, and its writer is told. The same happens when Claude is down or at its limit. You can undo it under Recent actions. Also with Claude off, reviews are no longer checked for spoilers, and reports get no note. Nothing gets stuck. Removing `ANTHROPIC_API_KEY` from GitHub does **not** turn Claude off, because Supabase keeps its copy. Use the switch.

### Claude's limits

Every call is counted before it is sent, and a failed call is never tried again.

| Limit | Normal value | What happens when it is reached |
| --- | --- | --- |
| Calls a day | 50 | The last 10 are kept for unclear posts, so spoiler checks and report notes pause after 40. At 50, unclear posts come to you |
| Calls a month | 1,000 | The same, with the last 200 kept for unclear posts |
| Per person, in 24 hours | 5 unclear posts, 3 spoiler checks, 3 report notes | Only that person's posts are affected: unclear ones come to you, reviews appear without a spoiler check, reports get no note |

Nothing breaks at a limit, and nothing more is sent. The day starts again at midnight UTC, which is the evening before in the US, and the month on the 1st.

To change the daily and monthly limits, put your own numbers in place of 50 and 1000:

```sql
update public.check_settings set claude_daily_limit = 50, claude_monthly_limit = 1000 where id
returning claude_daily_limit, claude_monthly_limit;
```

A higher limit can cost more, so ask Claude for the expected cost first. A daily limit of 10 or less leaves nothing for spoilers and report notes.

To change the limits for one person:

```sql
update public.check_settings
set claude_person_unclear = 5, claude_person_spoiler = 3, claude_person_triage = 3 where id
returning claude_person_unclear, claude_person_spoiler, claude_person_triage;
```

### If the free check is down

You don't have to do anything. Posts wait and are tried again. After an hour, posts by established accounts are shown, and checked once the service is back. Posts by new accounts (less than 3 days old, or fewer than 3 logs) keep waiting, and so do imported posts, whoever they belong to.

If the "running late" line stays for more than a few hours:

1. Look at https://status.openai.com for a problem with their service.
2. In the Supabase dashboard open **Edge Functions**, **checks**, **Logs**, and look for "the free check failed" with a number. 401 or 403 means the OpenAI key is wrong or isn't allowed to use moderation (step 3 of "Switching everything on, in order"). 429 means OpenAI is asking us to slow down, or a spending limit was reached or the credit ran out (same step). Tell Claude the number, never the key.
3. **If the log says "OPENAI_API_KEY is missing"**, Supabase has no OpenAI key. Then no text is read and nothing is sent to OpenAI or Claude. As in any outage, posts by established accounts are shown after an hour, unread, and Moderation shows the "running late" line. On the **Edge Functions** page find **Secrets** and look for `OPENAI_API_KEY` in the list of names. If it is missing, check that it is saved in GitHub, then run **deploy-db**, which copies it.
4. If it will take long, you can turn all the checks off (above). New posts are then public without being read.

If **Claude** is down, unclear posts simply come to your queue.

### A post is stuck

A post that can't be read goes to your queue by itself after a few tries, with "The check couldn't read it". If someone says their post isn't showing and it isn't in your queue:

1. GitHub, **Actions**, **checks-sweep**, **Run workflow**. Wait two minutes.
2. If it is still waiting, find its number (`id`). Put the person's username in place of `theirname`, and keep the quotes. This shows up to 20 of their waiting posts:

   ```sql
   select k.id, k.kind, p.username, k.status, k.created_at
   from public.content_checks k
   join public.profiles p on p.id = k.user_id
   where k.status in ('pending', 'needs_claude') and p.username = 'theirname'
   order by k.priority, k.created_at
   limit 20;
   ```

3. Send it to your queue. Put its number in place of 123. The answer is one empty row; no row at all means that post isn't waiting any more.

   ```sql
   select public.check_to_staff(k, 'failed')
   from public.content_checks k
   where k.id = 123 and k.status in ('pending', 'needs_claude');
   ```

4. Open it in Moderation, read it, and press **Approve** or **Remove**.

### Unusual ratings (review bombing)

A title is flagged when all of this is true within 24 hours: at least 30 people rated it, at least 5 times more than usual, at least 70% of them at one end (2 stars or less, or 4.5 and up), and at least half have new accounts. Ratings given in the app and imported ones are looked at separately. This uses neither OpenAI nor Claude.

You get an **Unusual ratings** case with the numbers. What happens to the score until you decide:

- **Given in the app:** the new accounts' ratings are left out.
- **Imported:** this is only an alert, and they all still count. The case says "imported". Many honest people import at launch, and a film lots of people dislike can set it off too.

Your two answers, for both kinds:

- **Count them** if it looks like honest excitement.
- **Keep them out** if it looks organized.
- Changed your mind? **Undo** is in Recent actions.

Things to know:

- **At launch, honest rushes can set this off.** Nearly every account is new, and titles have no rating history yet. Thirty people loving a new release is enough.
- **Decide at launch whether to raise the minimum.** About 100 people is a suggestion, not a measured number. Lower it again once most active people have older accounts.

  ```sql
  update public.check_settings set ratings_min = 100 where id returning ratings_min;
  ```

- **After "Keep them out", someone who logs the title again counts**, unless a new wave is flagged.
- Nobody is told. A careful person could still notice that the score includes fewer ratings than the page shows.

### What is sent to outside services

The privacy policy has to say this. It comes from the code. While the checks are off, nothing people write is sent to OpenAI or Anthropic (the nightly recommendations do send OpenAI public information about titles), and nothing goes to Cloudflare while the bot check is off. The table covers only these checks, not everything a privacy policy needs.

| Service | When | What it gets |
| --- | --- | --- |
| **OpenAI** (the free check) | Every new or changed text by anyone except staff, also from private accounts and imports. After step 6 below, everyone's older texts too | The text itself and nothing with it: reviews, comments, list names and descriptions, notes on lists, Top 5 notes, ideas (title and text), display names, bios and usernames |
| **Anthropic** (Claude, only when switched on) | Texts the free check found unclear | The text (any of the kinds above) and what kind it is. Except for a username: also the name, year and type (movie or TV) of the title it is about. For a comment: also the review it answers, or the name of the list it is on, which someone else may have written |
| | New reviews that passed and aren't marked as spoilers, if the title came out in the last two years or is a running show | The review, and the title's name, year and type |
| | Reported posts | The review, comment, list or idea (for a reported profile, the display name and bio), what kind it is, the title's name, year and type, the reasons picked, and the number of reports. Not who reported it, and not what they wrote |
| **Cloudflare** (the bot check) | Someone opens the sign-in page on the website, or asks for a code | From the visitor's own browser or phone: the IP address and technical details about the browser, device and connection, and which site it is. Once CAPTCHA is on, Supabase also asks Cloudflare whether the pass is real. We don't send Cloudflare the email address |

**Names are sent only as text to be checked.** A username, display name or bio goes by itself, like any other text (a reported profile's name and bio go together). We never attach a name, username, email address or account number to someone's review, comment or other post. People can of course write names inside their own texts, and those go along.

### Switching everything on, in order

Go down this list with Claude. **Each step needs your yes**, and you can stop after any of them. You enter every key yourself, straight into GitHub, Supabase or Cloudflare. Never put one in a chat or a file.

1. **Put the code live, everything still off.** Merge the pull request and wait until `deploy-db` is green. It updates the database first, then the `checks` function. Saving and opening logs may pause for a moment while it runs; at today's size that is fine. It starts by itself once the tests on `main` have passed. **checks-sweep** may fail a few times before that, with `Answer: 404`; that is normal. When `deploy-db` is green, wait 10 minutes and look at the timer (the command is under "See how it's doing"). A line with `202` proves that the timer and the `checks` function both work. Anything else means they don't: stop here and tell Claude. Then run the first command under "See how it's doing" (both switches should say `false`). On a computer, open `/app-check` on the live site and ask Claude to check its security header (`content-security-policy`) there, once.
2. **Get a phone version with this work to everyone.** The checks stay off until then. In older versions, saving a form can erase words that are still waiting, and our spoiler blur is missing in some places. Because this version contains new phone parts, it must be a new build.
3. **Check that the OpenAI key may use the free check.** The key was made for recommendations. Sign in at platform.openai.com. (OpenAI changes its menus, so names may differ a little; look for the words in bold.)
   - **Permission.** Open the project Screenbuff uses, then its **API keys** page, find the key and click the edit (pencil) icon. If **Permissions** says **All**, you're done. If it says **Restricted**, look for the **Model capabilities** group. **Moderations** inside it, or the whole group if there is no separate line, should be set to **Request** (it may be called Write). Leave **Embeddings** as it is, because recommendations need it. If it says **Read only**, change it. OpenAI's help pages don't spell out this permission, so the real proof is that steps 4 and 5 work. Changing permissions doesn't change the key, so nothing needs to be copied again.
   - **Spending limit.** In the project's settings open **Limits** and look at **Spend**. The free check costs nothing, and OpenAI says it doesn't count towards the monthly usage limits. But if **Enforce a hard limit** is on and recommendations use up the amount, OpenAI refuses the project's requests until the next month, and it doesn't say that the free check is spared. You should see this month's spending well below the limit. If it has been reached, new posts would wait as in "If the free check is down". Also check on the **Billing** page that prepaid credit hasn't run out.
4. **Measure the free check, at no cost.** Claude writes made-up sample reviews (ordinary, violent plots, films about suicide, nasty, spammy) and prepares a small script, which you run with your own OpenAI key. Together you look at the scores, and Claude adjusts the four cut-offs if needed: 0.5 for someone at risk, 0.2 for sexual content about children, 0.98 for a threat that is hidden without a person when Claude can't be asked, and 0.3 for naming a reason. They are guesses until then. **Changed cut-offs are new code:** they must be merged, and `deploy-db` must be green, before you go on to step 5.
5. **Turn the checks on, with Claude still off.** For anyone but you and your test accounts, the join step comes first (see "Join step and legal pages"): it asks people's permission, and the checks skip everyone who hasn't given it. From here on, posts are sent to OpenAI. While only you and your own test accounts use the app, that is fine. **Before real people use it with the checks on, a privacy policy must be published** that names OpenAI, Anthropic and Cloudflare Turnstile and says what each one gets (see "What is sent to outside services" above). If it isn't ready when your test is done, turn the checks off again (all three steps under "Off").

   Use the "On" command above. Then test with an ordinary account, **not `tylerb`**, because staff posts are never held:
   - Write a friendly review. The website in a private window should show it within a minute.
   - Write the same harmless comment on three different reviews. The third should reach your queue as an **Automatic check**. Until you approve it, only its writer sees it. Press **Approve** and check that it appears.
   - Run the first command under "See how it's doing". `last_free_ok_at` should show a time a moment ago (in UTC). That proves the OpenAI key works.
   - If nothing appears, see "If the free check is down". If you can't fix it quickly, turn the checks off again.
6. **Have existing posts read.** Only once the privacy policy is published and the join step is on, because this sends other people's posts too. Posts of people who haven't agreed yet are skipped; run it again later for those. They stay visible while they wait. First run the first command under "See how it's doing": `enabled` must be `true`. (With the checks off, the command below also answers `0`, but it has done nothing.) Then run this again and again until it answers `0`:

   ```sql
   select public.checks_backfill(500);
   ```

   The reading happens in the background and can take hours. Unclear posts come to your queue and stay visible until you decide. A post that clearly breaks the rules is hidden, and its writer is told.
7. **At launch, decide about `ratings_min`** (see "Unusual ratings" above).
8. **Claude, only if you want it, and only once the privacy policy is published.** Skip this and everything else still works.
   - In the Claude Console (platform.claude.com; menu names may differ a little), check three things. The credit is shared with your other app, so they are what protects it:
     - On the **API keys** page, the key saved in GitHub as `ANTHROPIC_API_KEY` belongs to a workspace used only for Screenbuff, not to the "Default" one.
     - On the **Spend limits** page (platform.claude.com/spending/spend-limits), under **Workspace limits**, that workspace has its own low monthly limit.
     - On the **Billing** page, in the credit balance part, **auto-reload** is off.
   - Ask Claude for the expected cost of one small measuring run on made-up reviews. **Nothing paid runs before you say yes to that cost.**
   - If the results are good, use the "On" command for Claude, and look at the number of calls in Moderation the next day.
9. **The bot check on the website.** The privacy policy must be published first here too, once real people sign in. In the Cloudflare dashboard, find **Turnstile** in the menu, open the Screenbuff widget, and check that its list of hostnames has every address the site uses. In Vercel, add `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the *site* key, which is public) for Production and redeploy.

   **Getting a code proves nothing yet.** Until step 11, codes are sent even when the bot check is broken. So prove that it works:
   - **The website sends a pass.** Do this with Claude, in Chrome on a computer. On the sign-in page press F12, open the **Network** tab, and ask for a code. Click the request whose name starts with `otp` and open **Payload**. Under `gotrue_meta_security` there must be a `captcha_token` with a long text behind it. If it is missing or empty, the bot check isn't working. Only look: don't copy it, and don't put a screenshot of it in a chat. Do the same with "Send a new code".
   - **The page for the phones works.** Open `/app-check` on the live site, in a normal browser. Good: "Checking you're human…" for a moment, then Cloudflare's box says it succeeded, perhaps after you tick it. (If the widget is set to "Invisible" in Cloudflare, the page just ends up empty.) Not good: "This check isn't in use right now." means the site key isn't live yet. "We couldn't check you're human. Try again." means the check failed; look at the hostnames first.
10. **The bot check on the phone.** This needs a **new app build** with `EXPO_PUBLIC_TURNSTILE` set to `on` and `EXPO_PUBLIC_SITE_URL` set to the website's final address. That address must not send people on to another one (for example from `screenbuff.app` to `www.screenbuff.app`), or the check can't run. If the address ever changes, make a new build first. Test it on an iPhone and an Android phone (`docs/launch-test-checklist.md`, section 8c).

    Here too, getting a code proves nothing yet. **Don't go on to step 11 without both of these proofs, on an Android phone and on an iPhone:**
    - **The app passes its token on.** Claude sets up a test copy of the server with CAPTCHA already on, using Cloudflare's public test keys, and a test build that uses it. There a code is refused without a token, so a code that arrives is proof. How it works: Claude runs the whole test copy on this computer, the website included, and the phone must be on the same Wi-Fi. The codes don't go to your real email; they arrive in the test copy's own mailbox, which Claude opens. The test copy has no secure (https) address, so the check runs there only in a development build that uses this computer's local address, not in the real app.
    - **The real build passes Cloudflare's real check.** Pick a quiet moment and close every sign-in page, because the website counts too. In Cloudflare open **Turnstile**, then the analytics of the Screenbuff widget (names may differ), and write down **Challenges solved**. Ask for one code on the Android phone, wait a few minutes, and reload: the number must have gone up, and the phone's system should appear in the list of operating systems. If only **Challenges issued** went up, the phone was asked but didn't pass. Then do the same on the iPhone. If you can't tell, try again later; don't guess.

    "Solved" means that Cloudflare gave the phone a pass. It doesn't show that the pass reached Supabase, which is why the first proof is needed too. **Siteverify requests** and **Valid tokens** should stay at zero until step 11, because nobody asks Cloudflare about the passes before then.

    Then wait until people have updated.
11. **Supabase's CAPTCHA switch, last of all.** Only when all the proofs in steps 9 and 10 have worked. After this, older app versions can't get a sign-in code. People who are signed in stay signed in.
    - In Supabase open **Authentication** and find **Bot and Abuse Protection**. The name may differ (for example "Attack Protection"); look for the page with a CAPTCHA switch. Turn on **Enable CAPTCHA protection**. Choose **Turnstile**, paste the *secret* key from Cloudflare, and click **Save**.
    - Straight away, get a code and a new code on the website and both phones. Now a code does prove that the check works, and **Valid tokens** in Cloudflare should start to rise. If one of the three gets no code, turn the switch off again (below). If "Continue with Google" is on, also sign in with a real Google account.

**If people can't sign in after step 11:** in the same place, turn **Enable CAPTCHA protection** off and click **Save**. Do this first, before looking for the cause. Leave the keys in Vercel and the app alone; with the switch off they stop nobody.

#### For Claude / developers

- **Migrations:** `20261220000000_checks_hold`, `20261220000001_checks_results`, `20261220000002_checks_spoilers_triage`, `20261220000003_rating_holds`, `20261230000000_at_risk_reports`, `20261231000000_checks_timer`, `20261231000001_import_waves`. All settings are in the one row of `check_settings`; the review-bombing numbers are its `ratings_*` columns.
- **Function:** `supabase/functions/checks`, logic in `packages/catalog/src/handlers/checks.ts` (cut-offs in `THRESHOLDS`). It answers 202 to the sweep (`x-cron-secret`) and to any signed-in person, and works in the background.
- **Timer:** the pg_cron job `checks-wake` runs `checks_wake()`, which posts to the function with pg_net. Its address and secret are in Vault (`checks_url`, `checks_cron_secret`), saved by the last step of `deploy-db.yml`. To change `CATALOG_CRON_SECRET`, change it in GitHub and run **deploy-db**. Never add `net` to the exposed API schemas. `cron.job_run_details` shows whether the job itself ran.
- **`mod_checks_status()`** gives the same `waiting` number, but only to signed-in staff, so it is refused in the SQL editor. `check_settings` and `content_checks` can be read there.
- **One question per text:** `claude_asked` remembers every question by post and words, and outlives switching off, so Claude isn't asked twice about the same words on the same post.
- **Bot check:** only Supabase enforces it. Without a token the apps send the request anyway. Keep CAPTCHA off in `supabase/config.toml`, because the tests sign in with passwords, and leave `EXPO_PUBLIC_TURNSTILE` out of `mobile-e2e.yml`.
- **After it is live:** remove the "Remove after piece 5 part 2 is live" fallbacks in `packages/db`.

## Join step and legal pages

New people say when they were born and agree to the terms before they pick a username. People who already have an account see the same screen once. **It is off until you turn it on**, and the legal pages don't exist on the site until they are published.

### What it does

- The minimum age is 13. The screen never says so, because the FTC wants the question to be neutral.
- **Someone under 13:** the account, the email address and any ideas are deleted at once, and that device can't answer again for a day.
- **The birth date isn't saved.** We keep that the person agreed, when, and to which versions.
- Until someone agrees, they can't pick a username, log, post or import, and nothing they wrote goes to OpenAI or Anthropic. They can still download their data or delete their account.
- Your own account (`tylerb`) has to agree too.

### Publish the legal pages

The drafts are in the private notes folder, with a list of what has to be done first. When every blank is filled in and a lawyer has looked at them, tell Claude to publish. Claude makes the SQL and runs it on the live database after your yes:

```
node scripts/legal-sql.mjs <folder with the drafts> privacy terms copyright intimate-images delete-account
```

A page with blanks is refused. Leave `supporter-terms` out until memberships go on sale. To change a page later, edit the draft and publish it again: people see the new version at once, and the old one is kept.

### Turn the join step on or off

In Supabase (**SQL Editor**), once the terms and the privacy policy are published:

```sql
select public.legal_set_join(true);   -- on
select public.legal_set_join(false);  -- off
```

After an important change to the terms, this makes everyone agree again: `select public.legal_set_join(true, true);`

**Phones:** app versions from before this work don't have the screen. Get a new build to everyone before you turn it on, or those people can't post until they update.

### When someone asks you to erase their usage data (PostHog)

Deleting an account doesn't delete what PostHog counted under its random account number. Do this **before** the account is deleted, because afterwards the number can't be looked up.

1. Make sure the request comes from the email address on the account.
2. In Supabase, open **Authentication** → **Users**, find the email address and copy the **User UID**.
3. In PostHog, open the Screenbuff project, then **People** (or **Persons**), and search for that number.
4. Open the person, choose **Delete person**, and also choose to delete their **events**. It can take a while before the events are gone.
5. Delete the Screenbuff account, if they asked for that too, and answer the email.

If the account is already gone, ask Claude.

## Stats, Wrapped and sharing (piece 7)

Piece 7 adds a Stats tab on every profile, a year-end "Wrapped" recap, picture cards people can share (reviews, Top 5s, lists, favorites, Wrapped slides), a Best Episodes page for each show, and the search-engine basics (page titles, link previews, and the files that tell Google what to list; see "Search engines" below). Plan: `docs/superpowers/plans/2026-12-12-stats-wrapped-sharing-seo.md`. It is split into two pull requests: #22 (the database and shared code, merged 2026-12-12) and the screens pull request (web and phone, still to merge).

### How hours are counted

- **Films and shows** count different titles, so watching the same movie twice adds one film, but it does add its hours twice.
- **A movie's hours** are its running time for every log.
- **A show's hours** come from what the person told us, in this order: the episodes they checked off (each counted once, in the year it was checked); otherwise "watched through season N" (every aired episode of seasons 1 to N); otherwise every aired episode of the show; otherwise, if they only logged seasons, the episodes of those seasons.
- An episode with no running time uses the show's usual episode length. If that isn't known either, it counts as zero.
- Imported history counts too.
- Hours are rounded down ("412h"). Under one hour shows "<1h".

### Wrapped

- This year's Wrapped opens for everyone on **1 December** (US Eastern time). Past years' Wrapped can be opened any time. Before 1 December, only staff (you, as `tylerb`) can open this year's: go to your profile's Stats tab, then tap the Wrapped card.
- There is no setting to switch on; it appears on the Stats tab and has its own screen.
- A testing aid for Claude only: the database has a setting called `screenbuff.today` that makes Wrapped think it is a different date. It is never set on the live database.

**Each 1 December:**

1. Open your own Wrapped on the website and check the slides play through with sensible numbers.
2. On your phone, share one slide (Share a card) and check it arrives looking right.

### Looking at a share card in a browser

Every card is just a picture at an address starting with `/card/`. Paste the address into a browser to see it. For example, a public review's card is `https://screenbuff.vercel.app/card/review/{logId}?shape=story` (a tall 1080 by 1920 picture; use `?shape=square` for the square one). Cards for private accounts only show to the owner and to people who follow that account.

Cards are drawn on the server from fonts and emoji pictures that ship with the app. Writing systems without a bundled font (Arabic, Hebrew, Chinese, Japanese, Korean and a few others) are left out of the picture; a review that is mostly in one of those shows the star rating only. The emoji pictures are Twemoji, credited in `docs/credits.md`.

### Search engines (SEO)

SEO ("search engine optimization") just means making the site easy for Google and others to find and list. Two plain files help: `robots.txt` tells search engines which pages they may look at, and the sitemap is a list of all the public pages, so they don't miss any.

- The website reads `NEXT_PUBLIC_SITE_URL` (default `https://screenbuff.vercel.app`) and `NEXT_PUBLIC_SITE_INDEXING` (default off). The phone app reads `EXPO_PUBLIC_SITE_URL` and `EXPO_PUBLIC_SITE_INDEXING` for the links it shares.
- While indexing is off, every page tells search engines to stay away. Preview deployments (the test copies Vercel makes for pull requests) are always kept out, whatever the setting.
- The sitemap list is at `/sitemap-index.xml`, not `/sitemap.xml`, because Next.js uses `/sitemap.xml` itself. `robots.txt` points to it. Suspended and private accounts are left out.
- A show's Best Episodes page (`/tv/{slug}/best-episodes`, with real fan counts) is only offered to search engines once at least 3 people have a Top 5 for the show.

### For Claude / developers

- **Wrapped date:** the date comes from `public.wrapped_today()`, which reads the `screenbuff.today` setting if it is set.
- **Migrations:** `20261213000000_stats` and `20261213000001_wrapped` are live (PR #22). `20261213000002` (sitemap helpers, and `best_episodes` with fans) ships with the screens pull request. The website deploys about ten minutes before `deploy-db` applies it, so the code has fallbacks for that gap, marked "remove later" (the missing `fans` column and the missing sitemap functions). **Follow-up:** once the screens pull request's migration is live, remove those fallbacks.
- **Share cards** use `satori` and `@resvg/resvg-js` (a native add-on; Vercel runs its Linux build). Fonts are `@fontsource` latin and latin-ext only.
- **Phone share panel:** Share and Copy link (`expo-clipboard`, added 2026-12-12; it copies the same page address as the website). There's no "Save image" button (`expo-media-library` isn't installed): the system share sheet offers Save Image instead. Adding `expo-clipboard` means phones need a new app build to get Copy link.
- **Tests:** the Maestro flow `stats_and_share.yaml` was written but not run on a local machine; CI's `mobile-e2e` runs it. It doesn't cover Wrapped, because its fresh test user has no logs.

## Recommendations (piece 6)

Piece 6 adds personal picks. Home shows a "Picked for you" row, "Want something bolder?" opens the "Something different" page, every title page has "More like this", and people can hide titles with "Not interested" or "Already seen" (and undo that under Settings, "Hidden from picks"). Plan: `docs/superpowers/plans/2026-12-13-recommendations.md`. Design: `docs/superpowers/specs/2026-12-12-recommendations-design.md`.

### How it works, in plain words

Each title gets a "fingerprint": a list of numbers, made by OpenAI from the title's description, genres and keywords, that captures what it feels like. Titles with similar fingerprints feel alike. A person's picks are the titles whose fingerprints sit close to the ones they rated highly (and far from the ones they rated low). For this, nothing a person writes is sent to OpenAI, only public information about titles. (The automatic checks are separate, and do send posts.)

### What runs when

- **Every night at 10:30 UTC** (after the catalog refresh), the GitHub job `recs-nightly` wakes up the `recs` function. In order, it: grows the pool of titles that can be suggested; fetches extra details and "where to watch" data from TMDB; makes new fingerprints; and builds picks for people who opened Home in the last 30 days.
- **It does its stages in order, and a lot of work fits in one go but not unlimited work.** The function works for about 100 seconds, then calls itself again, up to 40 times a night. The first nights, or right after someone imports a huge history, there can be more work than that. Then fingerprints and picks for some people can arrive a night late. Nobody is stuck meanwhile: when a person opens Home, the app asks for a fresh build for that person (at most once every 10 minutes each), so active people's picks stay fresh anyway. An ask that comes too soon (say, an import finishing right after a Home visit) isn't lost: the next Home visit after the 10 minutes asks again, and the nightly run does that person first. An ask spends at most about a minute fetching details before it builds, so a slow TMDB can't stop the build.
- **The first nights fill the pool.** Expect "Popular right now" instead of personal picks for everyone until the first fingerprints exist. That is normal.
- **Picks stay a while.** A pick someone tapped stays on their row for 3 more days, so it doesn't vanish under them.

### The OpenAI key

- The key lives in GitHub as the secret `OPENAI_API_KEY` (already saved). `deploy-db` copies it into Supabase every time it runs. If it isn't saved, `deploy-db` shows a warning and carries on.
- **Removing the key from GitHub does not remove it from Supabase.** To really take it away, ask Claude.
- The OpenAI project has a **hard monthly spending cap** (the amount is in the private strategy notes): OpenAI refuses further requests once it is reached. Nothing breaks: fingerprinting just pauses and everything else keeps working.
- Without a key the whole feature still runs, just without new fingerprints.

### What it costs

Pennies. TMDB calls are included in the TMDB plan (see the open business item about the commercial plan). The OpenAI fingerprints cost a tiny fraction of a cent per title, so even a big first fill is a few cents, and a normal night is far less than that. The OpenAI usage page (platform.openai.com, **Usage**) shows the real number.

### Running it by hand

GitHub, **Actions**, **recs-nightly**, **Run workflow**. It answers at once and keeps working in the background. A normal run is done in a few minutes, but the first fill (or the first run after adding the OpenAI key) can take much longer: the function works about 100 seconds at a time and hands on to itself, up to 40 times, so it can keep going for an hour or more. Do this after adding the OpenAI key, or if the pool looks thin.

### "No fingerprints": what that looks like and what to check

If Home shows "Popular right now" for everyone, even for people who rated many titles, fingerprints are missing. Check, in order:

1. The GitHub secret `OPENAI_API_KEY` exists, and `deploy-db` ran afterwards (it copies the key).
2. The Supabase function logs for `recs` (Supabase dashboard, **Edge Functions**, **recs**, **Logs**). Logs never contain the key.
3. The OpenAI usage page: no usage means the key isn't reaching the function; a "limit reached" message means the monthly cap was hit.

Then run `recs-nightly` by hand and look again after a few minutes. If you're stuck, tell Claude what you saw.

### The staff panel and the win rate

In **Moderation**, the **Recommendations** tab shows how well picks do, for the last 30 and 90 days, as totals only (never anyone's name). Rows are **Safe picks** and **Bold picks**. Columns:

- **Win rate:** of the picks that are decided, how many turned into a win. It shows a dash until something is decided.
- **A win** counts on the day the person logged the title in the app and rated it 3.5 or higher, within 60 days of first being shown it.
- **A miss** counts on the day its 60 days ran out with no win.
- **Still open:** picks younger than 60 days with no win yet. They are neither wins nor misses.
- **Shown, Tapped, Not interested, Already seen** and **Still open** count picks that were first shown in that window.
- Only things logged in the app count. Imported history never counts as a win.
- Favorites count as already seen, so a favorite title is never suggested.

### Tuning

The numbers that decide how picky or adventurous picks are sit together at the top of the `recs_build` function (how similar a pick must be, how many picks per liked title, the boost for titles on someone's own services, and so on). Tell Claude what feels off (too samey, too random) and it can change them with a small database change (a new migration: a short file of database instructions that `deploy-db` applies, like every other database change). Changes take effect the next time each person's picks are built.

### Where to watch needs a credit

The where-to-watch information comes from JustWatch through TMDB. Their terms require a credit wherever it shows: "Where to watch: data from JustWatch." The app puts it under every picks row and on the bold page. Never remove it.

### Analytics note

PostHog gets four new events: `pick_tapped`, `pick_dismissed`, `pick_undone` and `bolder_opened` (listed in `docs/analytics/tracking-plan.md`). They replace two older names that were never used, `recommendation_opened` and `recommendation_dismissed`. None carries a username.

### For Claude / developers

- **Migration:** `20261215000000_recommendations.sql` (new tables and functions, plus a `create or replace` of `export_my_data` that keeps every existing key). Needs pgvector: `halfvec(512)` fingerprints in `title_fingerprints`, cosine distance, HNSW index.
- **Tables:** `recs_pool` (titles eligible to be suggested), `title_extras`, `title_availability`, `title_fingerprints`, `feeling_keywords`, `recs_marks` (Not interested / Already seen), `recs_users` (build state), `recs_picks`, `recs_history` (every shown pick, for the win rate). All private to their owner by RLS; staff see only totals through `recs_stats()`.
- **Functions:** `recs_build(user)` (tunable constants at its top), `recs_users_to_build` (people who asked for a fresh build first, then the stale active ones), `recs_claim_kick` (once per 10 minutes per person), `get_my_picks`, `tap_pick`, `mark_pick` / `unmark_pick` / `my_hidden_picks`, `more_like_this`, `recs_stats`. Every pick is saved with `method = 'fingerprint_v1'`.
- **Edge Function** `supabase/functions/recs/index.ts` with the logic in `packages/catalog/src/handlers/recs.ts`. The cron path (header `x-cron-secret`) answers 202 and chains itself (cap 40 runs a night). The person path (their sign-in) is the "kick". `RECS_BUDGET_MS` (default 100 000, allowed 5 000 to 140 000) sets how long one run keeps starting new work. Without `OPENAI_API_KEY` the fingerprint stage is skipped.
- **Win-rate rulings (R6):** wins are grouped by the day the winning log was created, misses by `first_shown_at + 60 days`; Shown, Tapped, Not interested, Already seen and Still open are grouped by `first_shown_at`. Favorites are in the hidden set (R5).
- **Known small gaps (deferred):** a rating added after 60 days still counts as a win; rewatches stack a title's weight; adult or removed titles are re-fetched from TMDB every night; a permanently failing build only shows as warnings in the logs; a Home load can wait briefly on a build holding the person's row; `/for-you` isn't in `robots.txt` disallow.

## Where to watch (piece 8)

Every movie and TV page has a **Where to watch** section: your own services first ("On Netflix · one of your services"), then other services streaming it, then where to rent or buy, or "Not streaming right now." These are labels only. There are no buttons that open the streaming apps (your decision: labels are enough, and it avoids a paid data service).

- **Where the data comes from:** TMDB's free "watch providers" data, which TMDB gets from JustWatch. TMDB requires crediting JustWatch wherever it shows, so "Where to watch: data from JustWatch." sits under the section. Don't remove it.
- **When it refreshes:** whenever a title's page is opened and its details are older than a week, and every night for titles in the recommendations pool, on anyone's watchlist, or opened before.
- **Changing services:** Settings > "My streaming services" (website and phone) opens the same screen as sign-up.
- **Watchlist filter:** on your own watchlist, "On my services" shows only what streams on your services.
- **Not at launch, on purpose:** showtimes ("Playing near you") and ticket links. They would add a monthly data cost and earn almost nothing from tickets; "Showtimes near me" is the first idea on the Ideas board. Weekend box office charts also wait (they need a paid license). Budget and total gross already show in a movie's Details tab. See the private pricing notes (`G:\Screenbuff-private\business\data-pricing-research.md`, outside the repo).

#### For Claude / developers

- Rows live in `title_availability` (US). The catalog function stores them with `catalog_set_availability` right after `catalog_upsert` (failure is logged, never fails the page). Reads: `where_to_watch(title)` (anon + signed in; `mine` marks your services) and `get_watchlist_on_my_services(...)` (own watchlist only). `recs_extras_todo` includes watchlist titles. Migration: `20261217000000_where_to_watch.sql`.

## Supporters and ideas (piece 9)

Two things: the **Ideas** board, where anyone can suggest and vote, and the optional **supporter membership**. The board is open from day one. Memberships are built but **switched off** until you decide the price and the business side is ready.

### Running the Ideas board

The board is at `/ideas` on the website and under **Ideas** in the phone app's Account settings. Anyone can read it. Signed-in people can suggest up to 3 ideas a day and vote once per idea. "Showtimes near me" is there from the start, marked as from Screenbuff.

You manage ideas on the **website**, signed in with your staff account:

- **Set status:** Under review, Planned, In progress, Shipped or Declined. Planned and In progress show on the Planned tab. Shipped ideas move to the Shipped tab. Declined ideas leave every tab.
- **Merge into…:** for duplicates. The votes move over and nobody is counted twice. **A merge can't be undone**, so check the target first.
- **Remove idea:** hides it. **Undo** works while you are still on that page. After that, ask Claude to restore it.
- **Reported ideas** show up in the Moderation queue like reviews and comments, on the website and the phone, with the usual Undo.

The Moderation area also shows how many supporters there are and how many ideas are under review.

### What supporters get

A heart badge next to their name (profile, reviews, comments, ideas), **More stats** on their own Stats tab, and a "Try new features early" switch in Settings. No feature is marked "supporters first" yet, so the switch does nothing visible today.

People pay on the website only. The phone app never shows a price; its button opens the website.

### Before you turn sales on

Do these in order, with Claude. None of them is needed to launch the app itself.

1. **Settle the business side:** the company, the prices and the TMDB commercial plan.
2. **Test with fake money first.** Everything so far has only been tested against a pretend Stripe. Create a Stripe account, switch it to test mode, and have Claude run these on a local copy, **never against the live database**: subscribe, try to subscribe twice, a failed card, cancel, come back after cancelling, and delete an account that has a membership.
3. **Set up Stripe for real (live mode).** You do this part yourself:
   - Create one product with a monthly and a yearly price.
   - In the settings for failed payments, choose to **cancel the subscription** after the last retry. If it is left "past due" instead, that person keeps the badge and perks without paying.
   - Turn on the customer portal, and allow people to cancel and change their card.
   - Add a webhook (the messages Stripe sends us) pointing to `https://<your Supabase project>.supabase.co/functions/v1/billing`, with exactly these four events: `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `checkout.session.completed`.
   - Look for a checkout setting that limits each customer to one subscription, and turn it on if your account has it. Screenbuff already refuses a second membership; this is a backup.
4. **Save the secrets in GitHub** (repository **Settings**, **Secrets and variables**, **Actions**), never in a file or a chat: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, and `SITE_URL` (the website's address).
5. **Check for leftover test customers.** Ask Claude to confirm the live database has no billing rows from test mode. A test customer doesn't exist in live mode, so a leftover one would stop that person from deleting their account.
6. **Ask Claude to put in the displayed prices** (`SUPPORTER_PLANS` in `packages/config`). They must match Stripe. A plan with no price label is never offered.
7. **Open sales:** set the GitHub secret `SUPPORTER_SALES` to `on` and run `deploy-db`. Set `NEXT_PUBLIC_SUPPORTER_SALES` to `on` in Vercel and redeploy. For the phone, set `EXPO_PUBLIC_SUPPORTER_SALES` to `on` and make a new app build. Before that build, check Apple's and Google's current rules about linking out to pay.
8. **Ask Claude for two last safety steps** before anyone pays: fixing the Stripe API version the app uses, and a nightly check that supporter badges match Stripe.
9. **Buy one membership yourself**, check the badge appears, then cancel and refund it in Stripe.

### Turning sales off again

Delete `SUPPORTER_SALES` in GitHub (or set it to `off`) and run `deploy-db`. It only takes effect once that run finishes. From then on no new payment page can be opened. A payment page someone already had open can still be paid until it expires (normally within a day), so check Stripe the next day for any late ones. Then clear the website setting in Vercel and redeploy, so the button goes too. People who already pay keep their membership and can still manage or cancel it.

**Don't remove `STRIPE_SECRET_KEY` while anyone has a membership.** They couldn't cancel, and couldn't delete their account.

### When something happens with a payment

- **A card fails:** Stripe retries it. The badge normally stays while Stripe retries. When Stripe gives up and cancels (the setting in step 3 above), the badge goes.
- **Someone loses the badge but still has an open membership:** they still see **Manage membership**, so they can always fix the card or cancel.
- **Refunds:** a refund alone does **not** end the membership. Cancel the subscription in Stripe too.
- **Someone deletes their account:** their membership is cancelled first. If the cancellation fails, the account is not deleted and they are asked to try again. If someone gets stuck on this, check that Stripe is up and the key is still set, then ask Claude.
- **"I already have a membership" but they don't:** a first payment that was never finished can block a new one for up to about a day. It clears by itself.
- **Someone paid twice:** very unlikely (it takes two payment pages opened within about a second, both paid). Both show in Stripe; cancel and refund one.
- **Stripe emails you about failing webhooks:** a message or two about a deleted account is harmless. Many at once means the webhook secret or the function is broken; ask Claude.

#### For Claude / developers

- Tables: `billing_customers`, `billing_subscriptions` (no client grants), `ideas`, `idea_votes`. Migrations: `20261218000000_supporters.sql`, `20261218000001_ideas.sql`, `20261218000002_idea_reports.sql`.
- `profiles.supporter` is set only by `billing_apply_subscription` (service role). It is recalculated when a Stripe event arrives, not on a timer. Older events are ignored.
- Edge Function `billing` (`packages/catalog/src/handlers/billing.ts`): `checkout`, `portal`, `cancel_all`, and the signed webhook. Account deletion goes through `cancelAndDeleteAccount` in `packages/db`; `delete_my_account` raises `active_membership` while a live row exists.
- Account deletion now depends on the `billing` function being deployed, even for people who never paid. Deleting an `auth.users` row directly bypasses `active_membership` and the Stripe cancellation.
- Ideas outlive their author (`author_id` becomes null, shown as "A former member").

## Piece 7 go-live

Right after the screens pull request goes live (once `deploy-db` has gone green), check these on the live site and your phone:

1. Open your own **Stats** tab (your profile, then **Stats**). Your numbers should show, with no error message.
2. Share a card to your phone: open one of your reviews, press **Share**, wait for the picture, and send it to yourself (on the phone app, use the share sheet; on the website, **Download image**). The picture should look right and not be blank.
3. Paste a link to one of your public reviews into a messaging app (iMessage, WhatsApp, Slack). A small preview with the card picture should appear.
4. Open a card address on the live site in your browser, for example `/card/review/<number>` for one of your own reviews. A picture should load, not an error page.

If any of these fails, tell Claude what you saw. Nothing here needs undoing: the website can be rolled back (see the top of this file).

## Piece 5 go-live

Do these in order once both pull requests are ready:

1. Merge the backend pull request (#18, the database and shared code).
2. Wait for `deploy-db` to go green (GitHub, **Actions**, `deploy-db`). Don't merge the next one until it does. While it runs (usually ten minutes or so), the website keeps working: profile pages and comments are built to cope with the database not being updated yet, and everything else is unchanged. If `deploy-db` goes red instead, roll the website back: open the Vercel dashboard, go to **Deployments**, pick the previous deployment, and choose **Instant Rollback**. Then tell Claude. (Rolling back doesn't undo database changes, see the rollback section at the top.)
3. Merge the screens pull request (the web and phone screens).
4. Make yourself staff on the live site (see "Make yourself staff" above).
5. Try one report from start to finish with a second account: report a review, find it in the Queue, press **Remove**, check the notice shows for the author, then press **Undo** in **Recent actions** and check it is back.

## Piece 3 go-live: done, items still open

Piece 3 (follows, lists, comments, notifications) went live on 2026-12-09: the database pull request (#9), then `deploy-db`, then the screens (#10). Automated tests covered the two-account flows on a copy of the site. Still open:

- **Live check with two accounts** waits for real sign-up emails. It is step 1.6 of the going-live checklist below.
- **Check analytics.** After visiting a profile, PostHog and Sentry should show `/u/[username]`, never a real username.
- **A real iPhone build** needs the Apple developer account. Until then, Claude can run the app for Expo Go on your iPhone. Try editing a ranked list (drag to reorder), which can't be fully tested on a computer.

## Piece 2 go-live: done, two items still open

Its steps (saving the TMDB key and the cron secret, merging, `deploy-db`, the first `catalog-refresh`, and the live check) are finished. These two items are still open and don't change the live service:

- Swap in the official TMDB logo (it is a placeholder badge for now).
- Get TMDB's commercial plan before the public launch.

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
6. **Live check with two accounts** on https://screenbuff.vercel.app (two real email addresses; delete the test data afterwards):
   - Account A follows account B (a public account); B appears in A's friends feed after B logs something.
   - Switch B to private. A new follower now becomes a **request**, B approves it, and the follower can then see B's activity.
   - Make a list, and add a comment that @mentions the other account.
   - Check the other account gets a notification in the bell, and that turning that notification type off in settings stops the next one.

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

### 6. Full app test before launch

Near launch, once the app is close to finished, Tyler and Claude go through `docs/launch-test-checklist.md` together, one line at a time. It covers every feature on the website and both phones, including the hands-on checks left over from earlier pieces (big and real imports, real-phone sharing, link previews, the two-account checks). Add new checks to that file as each piece is finished.

### 7. Safety tools (piece 5)

1. **Support email.** Once the screenbuff.app domain is bought, set up email forwarding so `support@screenbuff.app` reaches your inbox. Every removal notice and the suspended sign-in message point people there.
2. **DMCA agent.** Register a designated agent with the US Copyright Office (copyright.gov, a small fee). You do this yourself. It protects the app when someone posts copyrighted material.
3. **Make yourself staff on the live site** (see "Moderation (piece 5)" above), and try one report end to end with a second account.

### 8. Legal pages and the join step

Publish the legal pages, get the phone build with the join step to everyone, then turn the step on. See "Join step and legal pages" above. Do this before anyone but you and your testers can sign up, and before the automatic checks go on.

### 9. Search engines (piece 7)

Do this once the screenbuff.app domain is connected to the website. Until then the site stays hidden from search engines on purpose.

1. In Vercel (**Production** only), set `NEXT_PUBLIC_SITE_URL` to `https://screenbuff.app` and `NEXT_PUBLIC_SITE_INDEXING` to `true`. For the phone app build, set `EXPO_PUBLIC_SITE_URL` to the same address (and `EXPO_PUBLIC_SITE_INDEXING` to `true`).
2. Redeploy the website, so the new settings take effect.
3. Open `https://screenbuff.app/robots.txt` and `https://screenbuff.app/sitemap-index.xml` and check both load. `robots.txt` should allow crawling and point to the sitemap list.
4. Add the site to Google Search Console and submit `https://screenbuff.app/sitemap-index.xml`. You do this yourself, signed in with your own Google account.
