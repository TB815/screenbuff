# Recommendations (piece 6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Personal "Picked for you" and "Something different" rows, "More like this" on title pages, a "Hidden from picks" settings screen and a staff win-rate panel, on the website and the phone app, built from title fingerprints stored in our own database.

**Architecture:** A candidate pool of well-known TMDB titles gets extra data (keywords, countries, people, US where-to-watch) and an OpenAI fingerprint (`text-embedding-3-small`, 512 numbers, stored as pgvector `halfvec`). One new Edge Function, `recs`, does the slow work in self-chaining background runs (like `import`): nightly it grows the pool, fetches extras, fingerprints and rebuilds picks; a signed-in person can also "kick" it to build their own picks at once. Everything about choosing picks (taste blend, safe and bold rows, exclusions, reasons as data, popular fallback, More like this, the win rate) lives in SQL functions, so it is tested with pgTAP and Home only ever reads saved rows. The apps turn reason data into words with shared helpers in `packages/db`.

**Tech Stack:** Supabase Postgres + pgvector 0.8 (`halfvec`, HNSW), pgTAP, Deno Edge Functions, TypeScript (vitest), Next.js 16 (web), Expo Router (phone), Tamagui (`packages/ui`), Playwright, Maestro.

**Spec:** `docs/superpowers/specs/2026-12-12-recommendations-design.md`

## Global Constraints

- New migration file: `supabase/migrations/20261215000000_recommendations.sql` (Tasks 1-3 all append to this one file, in task order). Backward-compatible: only new tables, new functions, and a `create or replace` of `export_my_data` that keeps every existing key.
- pgvector: `create extension if not exists vector with schema extensions;` Fingerprints are `extensions.halfvec(512)`, compared with cosine distance (`<=>`), indexed with `hnsw (embedding extensions.halfvec_cosine_ops)`.
- OpenAI: model `text-embedding-3-small`, request `dimensions: 512`, key from the `OPENAI_API_KEY` secret, server code only. With no key, fingerprinting is skipped and everything else still runs.
- Every saved pick records `method = 'fingerprint_v1'`.
- A win: the person logs the title (`logs.source = 'app'`) within 60 days of `first_shown_at`, rated 3.5 or higher. Picks younger than 60 days with no win are "still open", not misses.
- A tapped pick stays for 3 more days. "Active" = opened Home (read picks) within 30 days.
- Never suggested (every row, and More like this for a signed-in viewer): titles the person has logged (any log kind), marked, put on their watchlist, or that are unreleased (`release_date` null or after today). More like this for a signed-in viewer drops logged and "Already seen" titles; signed out it drops nothing personal.
- Privacy: picks, marks and pick history are readable only by their owner (RLS); `recs_stats()` is staff-only and returns totals only. Analytics never carry usernames; title ids are fine.
- `packages/ui` must not import `packages/db`. CI builds the web app with no settings: nothing at build time may need the OpenAI key or the database.
- Exact copy:
  - Home row: `Picked for you`; fallback heading `Popular right now`; fallback line `Rate a few titles you've watched to make these picks personal.`; link `Want something bolder?` (hidden on the fallback).
  - Bold page heading `Something different`; route `/for-you` (web), `for-you` (phone).
  - Card buttons `Not interested` and `Already seen`; screen-reader labels `Not interested in {Title}` and `Already seen {Title}`.
  - Title page row `More like this`.
  - Settings link and screen heading `Hidden from picks`; per row button `Undo`; marks shown as `Not interested` / `Already seen`; empty text `Nothing hidden. Titles you mark Not interested or Already seen show up here.`
  - Where to watch: `On {Service}`, `Rent on {Service}`, `Buy on {Service}`, `Not streaming`.
  - Reasons: `Because you loved {Title}`; `Same {feeling} as {Title}, {difference}`; `Like {Title}, but {difference}`; popular cards `Popular right now`.
  - JustWatch credit, under every picks row and on the bold page: `Where to watch: data from JustWatch.`
  - Moderation tab `Recommendations`; panel rows `Safe picks` and `Bold picks`; columns `Win rate`, `Shown`, `Tapped`, `Not interested`, `Already seen`, `Still open`; windows `Last 30 days` and `Last 90 days`; a win rate with nothing decided yet shows `—`.

## Review Focus

1. A title the person already logged (including through an import, or a show they logged only one season of) appears in a row anyway. Expected: never, in safe, bold, popular, or More like this when signed in. (Task 2 test `recs_never_suggests_seen`.)
2. Someone else's picks, marks or history leak, or someone triggers a build for another person. Expected: owner-only reads; `recs_build` callable only by the service role; the kick builds only the caller. (Task 1 test `recs_tables_owner_only`, Task 4 test `kick builds only the caller`.)
3. A person whose loved titles have no fingerprints yet (obscure titles, or no OpenAI key) sees an empty or broken Home. Expected: the `Popular right now` row. (Task 2 test `recs_popular_when_too_little`.)
4. The very first night, before the pool exists, or a title page whose title has no fingerprint. Expected: Home shows the popular row from whatever titles exist (or no row at all if none), and the title page shows no More like this row and makes no OpenAI call. (Task 2 tests `recs_popular_falls_back_to_titles`, `more_like_this_empty_without_fingerprint`.)
5. Repeated Home loads, or OpenAI failing every time, run up work or cost. Expected: at most one kick build per person per 10 minutes; the nightly chain stops after 40 runs or when a run makes no progress. (Task 4 tests `kick is refused within 10 minutes`, `chain stops when a run makes no progress`.)

---

### Task 1: Database storage, marks and the seed

**Files:**
- Create: `supabase/migrations/20261215000000_recommendations.sql`
- Create: `supabase/tests/recs_storage.test.sql`
- Modify: `supabase/seed.sql` (append a "recommendations" section)
- Regenerate: `packages/db/src/database.types.ts` (`pnpm db:types`)

**Interfaces:**
- Produces (tables, all `public`):
  - `recs_pool(title_id bigint pk → titles on delete cascade, added_at timestamptz default now())`
  - `title_extras(title_id bigint pk → titles cascade, keywords text[] default '{}', origin_countries text[] default '{}', fingerprint_text text not null, extras_synced_at timestamptz default now())`
  - `title_availability(title_id → titles cascade, country_code text check (char_length = 2), provider_id int, provider_name text not null, kind text check in ('stream','rent','buy'), display_priority int, pk (title_id, country_code, provider_id, kind))`
  - `title_fingerprints(title_id bigint pk → titles cascade, embedding extensions.halfvec(512) not null, text_md5 text not null, model text not null, created_at timestamptz default now())` + HNSW index
  - `feeling_keywords(keyword text pk, feeling text not null)`, seeded (list below)
  - `recs_marks(user_id uuid → profiles cascade, title_id → titles cascade, mark text check in ('not_interested','already_seen'), created_at, pk (user_id, title_id))`
  - `recs_users(user_id uuid pk → profiles cascade, last_home_at timestamptz, wanted_at timestamptz, built_at timestamptz, kicked_at timestamptz)`
  - (Task 2 adds `recs_picks`; Task 3 adds `recs_history`.)
- Produces (service role only; `revoke execute ... from public, anon, authenticated`):
  - `recs_pool_add(p_title_ids bigint[]) returns int` (rows newly added)
  - `recs_extras_todo(p_max int, p_user uuid default null) returns table(title_id bigint, media_type text, tmdb_id int)`: titles that are in the pool or are an *anchor* (in someone's favorites, a `show` log with Top 5 picks, or a log rated ≥ 4 or liked), or a title whose page someone has opened (`titles.details_synced_at` not null, so More like this works on it after the next nightly run: the spec's "queued"); restricted to `p_user`'s anchors when given; with no `title_extras` row or `extras_synced_at` older than 7 days. Anchors first, then pool titles by `popularity desc`, then opened titles.
  - `recs_extras_upsert(p_rows jsonb) returns int`: each row `{title_id, keywords[], origin_countries[], fingerprint_text, availability: [{provider_id, provider_name, kind, display_priority}]}`; replaces that title's US availability rows.
  - `recs_fingerprint_todo(p_max int, p_user uuid default null) returns table(title_id bigint, fingerprint_text text)`: extras rows with no fingerprint or `text_md5 <> md5(fingerprint_text)`; anchors first.
  - `recs_fingerprints_store(p_rows jsonb, p_model text) returns int`: each `{title_id, text_md5, embedding: number[512]}`.
- Produces (authenticated): `mark_pick(p_title bigint, p_mark text) returns void` (upsert), `unmark_pick(p_title bigint) returns void`, `my_hidden_picks() returns table(title_id bigint, media_type text, tmdb_id int, name text, slug text, poster_path text, release_date date, mark text, created_at timestamptz)` newest first.

The `feeling_keywords` seed (TMDB keyword → feeling phrase; Claude's call, Tyler may reword): `dystopia`→`bleak-future unease`, `found family`→`found-family warmth`, `revenge`→`slow-burn revenge`, `coming of age`→`coming-of-age ache`, `small town`→`small-town secrets`, `serial killer`→`creeping dread`, `heist`→`heist-movie thrills`, `time travel`→`time-bending puzzles`, `friendship`→`warm friendships`, `dark comedy`→`pitch-black humor`, `satire`→`sharp satire`, `survival`→`survival grit`, `conspiracy`→`creeping paranoia`, `psychological thriller`→`psychological tension`, `drug cartel`→`criminal-underworld tension`, `organized crime`→`criminal-underworld tension`, `family relationships`→`messy family ties`, `grief`→`quiet grief`, `loneliness`→`lonely-hearts melancholy`, `romance`→`swoony romance`, `road trip`→`road-trip freedom`, `parody`→`playful parody`, `supernatural`→`eerie supernatural chills`, `haunted house`→`haunted-house dread`, `artificial intelligence`→`uneasy tech dread`, `space`→`cosmic wonder`, `war`→`wartime intensity`, `courtroom`→`courtroom tension`, `investigation`→`twisty investigation`, `moral ambiguity`→`moral murk`, `antihero`→`antihero swagger`, `high school`→`high-school chaos`, `workplace comedy`→`workplace absurdity`, `based on true story`→`true-story weight`, `post-apocalyptic future`→`end-of-the-world grit`.

Seed additions (`supabase/seed.sql`, after the existing titles): four pool-only movies/shows that no other test uses — `Lantern Season` (tv), `The Quiet Ferry` (movie), `Saltwater Kings` (tv), `Midnight Cartographers` (movie) — all released in 2024-2025, added to `recs_pool`, each with a `title_extras` row and a synthetic fingerprint; the three existing seed titles get extras and fingerprints too but are **not** in the pool. `The Quiet Ferry` gets US availability `Netflix` (`stream`, provider id 8, priority 1). Synthetic fingerprints are 512-number vectors built in SQL (`array_fill(0, …)` with a few non-zero positions) so that `The Long Intermission` is closest to `The Quiet Ferry`, then `Midnight Cartographers`.

- [ ] **Step 1: Write the failing pgTAP file** `supabase/tests/recs_storage.test.sql` with these tests:
  - `recs_tables_owner_only`: as user A, `mark_pick` then `select` from `recs_marks` returns A's row; as user B the same select returns 0 rows; B can't `insert` into `recs_marks` for A (RLS error); `recs_users`, `title_fingerprints`, `recs_pool`, `title_extras`, `title_availability` are not writable by `authenticated`; `title_fingerprints` is not readable by `anon` or `authenticated` (raw vectors stay server-side).
  - `recs_service_functions_locked`: `has_function_privilege('authenticated', 'public.recs_extras_upsert(jsonb)', 'execute')` is false, likewise for `recs_pool_add`, `recs_extras_todo`, `recs_fingerprint_todo`, `recs_fingerprints_store`.
  - `recs_mark_and_undo`: `mark_pick(t, 'not_interested')` then `mark_pick(t, 'already_seen')` leaves one row with `already_seen`; `my_hidden_picks()` lists it; `unmark_pick(t)` empties it; `mark_pick(t, 'nope')` raises.
  - `recs_extras_and_fingerprint_todo`: after `recs_pool_add`, the title is in `recs_extras_todo(10)`; after `recs_extras_upsert` it is not, and it is in `recs_fingerprint_todo(10)`; after `recs_fingerprints_store` with `md5(text)` it is not; changing the extras text puts it back; a logged-and-loved non-pool title appears in `recs_extras_todo(10, that_user)` before pool titles.
  - `recs_availability_replaced`: a second `recs_extras_upsert` for the same title replaces its US rows rather than adding.
  - `recs_marks_cascade`: deleting the profile deletes its `recs_marks` and `recs_users` rows.
- [ ] **Step 2: Run it and watch it fail.** Run: `pnpm exec supabase test db supabase/tests/recs_storage.test.sql`. Expected: FAIL (relations don't exist).
- [ ] **Step 3: Write the migration's first part** (extension, the tables above with RLS on and owner-only select policies for `recs_marks`, the HNSW index, the `feeling_keywords` rows, the functions above as `security definer set search_path = ''`, grants as listed).
- [ ] **Step 4: Apply and rerun.** Run: `pnpm exec supabase migration up --local` then the test command. Expected: PASS.
- [ ] **Step 5: Add the seed section**, then `pnpm exec supabase db reset` and confirm `select count(*) from public.title_fingerprints` is 7 and `select count(*) from public.recs_pool` is 4.
- [ ] **Step 6: Regenerate types** (`pnpm db:types`), run the full DB suite (`pnpm exec supabase test db`; only the known local-only catalog tests 5 and 8 may fail), commit: `feat(db): recommendation storage, marks and seed`.

### Task 2: Choosing picks, reading them, and More like this

**Files:**
- Modify: `supabase/migrations/20261215000000_recommendations.sql` (append)
- Create: `supabase/tests/recs_picks.test.sql`
- Regenerate: `packages/db/src/database.types.ts`

**Interfaces:**
- Consumes: Task 1 tables and functions.
- Produces:
  - Table `recs_picks(user_id uuid → profiles cascade, row_kind text check in ('safe','bold'), position smallint, title_id → titles cascade, anchor_title_id bigint → titles on delete cascade, reason_kind text check in ('because','feeling','difference'), feeling text, differences text[] default '{}', score real not null, method text not null default 'fingerprint_v1', built_at timestamptz default now(), tapped_at timestamptz, pk (user_id, row_kind, title_id))`; RLS: owner select only; no grants for writes.
  - `recs_build(p_user uuid) returns int` (service role only): rebuilds both rows; returns how many picks were saved; sets `recs_users.built_at = now()`.
  - `get_my_picks(p_row text, p_limit int default 10) returns jsonb` (authenticated; `p_row` in `'home'`, `'bold'`): `{ "row": "safe"|"bold"|"popular", "needs_build": bool, "picks": [ { title_id, media_type, tmdb_id, name, slug, poster_path, release_date, anchor: {title_id, name, media_type, tmdb_id} | null, reason_kind: "because"|"feeling"|"difference"|"popular", feeling, differences, watch: {provider_name, kind, mine} | null } ] }`. Upserts `recs_users.last_home_at = now()`. `'home'` returns the safe row, or the popular row when the safe row is empty. `'bold'` returns the bold row (empty when there is none; never popular). Task 3 adds recording "shown".
  - `tap_pick(p_title bigint, p_row text) returns void` (authenticated): sets `recs_picks.tapped_at` on the caller's row (Task 3 adds history).
  - `more_like_this(p_title bigint, p_limit int default 12) returns table(title_id bigint, media_type text, tmdb_id int, name text, slug text, poster_path text, release_date date)` (anon + authenticated).
  - `recs_users_to_build(p_max int) returns uuid[]` (service role only): users with `last_home_at` within 30 days or `wanted_at` set, whose `built_at` is null, before today (UTC), or older than `wanted_at`; wanted first.
  - `recs_claim_kick(p_user uuid) returns boolean` (service role only): true and sets `kicked_at = now()` unless `kicked_at` is within 10 minutes.

How `recs_build` chooses (Claude's calls; constants named at the top of the function so they can be tuned):
- **Anchors** (only titles with a fingerprint): favorites weight 3; shows with Top 5 picks 3; logs rated ≥ 4 weight 2 (+0.5 for 5 stars); liked logs +1; logs rated ≤ 2 weight −1. Log weights decay with `watched_on` age: × `greatest(0.35, 0.5 ^ (age_days / 365))`. One weight per title (sum of its sources). Keep the 60 strongest positive anchors.
- **Too little**: fewer than 3 positive anchors → delete the person's picks, save nothing (Home shows popular).
- **Taste** = weighted sum of anchor fingerprints (negative weights subtract), as `extensions.vector`, cast to `halfvec(512)` for the index search.
- **Candidates**: the 300 pool titles nearest the taste, minus the exclusions in Global Constraints, minus anchors.
- **Nearest anchor** for each candidate: highest cosine similarity among positive anchors.
- **Safe row**: candidates whose nearest-anchor similarity ≥ 0.40; score = taste similarity + 0.04 if the title streams on one of the person's services (`user_streaming_services` ∩ `title_availability` kind `stream`, `US`); at most 3 per anchor; TV share = the person's share of `show`/`season` logs (0.5 with no logs), so of 20 slots `round(20 × share)` go to TV, refilled from the other kind if short. `reason_kind = 'because'`.
- **Bold row**: remaining candidates whose nearest-anchor similarity ≥ 0.33 and which differ from that anchor in at least one way; differences as codes in this order: `media:movie`|`media:tv`, `country:XX` (no shared origin country; the candidate's first country), `decade:1990` (different decade of release), `language:xx` (different `original_language`), `genre` (no shared genre). Keep the first two. score = taste similarity + 0.03 × number of differences + the same streaming boost; at most 2 per anchor; 20 slots. `feeling` = the alphabetically first `feeling_keywords.feeling` whose keyword is in both titles' keywords; `reason_kind = 'feeling'` when there is one, else `'difference'`.
- **Daily stability**: rows with `tapped_at` within 3 days are kept (first positions); the rest are replaced.
- **Popular row** (computed live in `get_my_picks`, not saved): pool titles (or, if the pool is empty, all titles) by `popularity desc`, minus exclusions, with titles on the person's services first among ties of rounded popularity; `reason_kind = 'popular'`, `anchor` null.
- **`needs_build`**: true only when the person has at least 3 positive anchor titles (fingerprinted or not) **and** (`recs_users.built_at` is null, or `wanted_at > built_at`, or `built_at` is before yesterday, UTC). So a brand-new person with nothing rated never kicks, and the first kick happens once they have rated enough (and isn't used up earlier).
- **`watch`**: the person's own stream service first, then any `stream` by `display_priority`, then `rent`, then `buy`; null when none. `mine` is true for the first case.
- **More like this**: the 12 pool titles nearest `p_title`'s fingerprint (excluding itself), released, and for a signed-in caller minus their logged and `already_seen` titles. No fingerprint → no rows.

- [ ] **Step 1: Write the failing pgTAP file** `supabase/tests/recs_picks.test.sql`, using small synthetic fingerprints (a helper in the test that builds a 512-number vector from three weights) and ~15 pool titles. Tests:
  - `recs_safe_row_named_reasons`: a person with 3 favorites gets safe picks, each with `anchor_title_id` set to the anchor it is nearest to, `method = 'fingerprint_v1'`, at most 3 per anchor.
  - `recs_never_suggests_seen`: titles the person logged (movie log, `show` log, and a `season` log of a show), marked either way, or watchlisted, and an unreleased title (null date) and a future title, never appear in `recs_picks` or in `get_my_picks('home')`; logging a pick after the build makes `get_my_picks` stop returning it before the next build.
  - `recs_bold_differences`: a candidate that is a movie near a TV anchor, with a shared mapped keyword, is saved in the bold row with `differences[1] = 'media:movie'` and the mapped `feeling`; one with no shared mapped keyword gets `reason_kind = 'difference'`; a candidate below 0.33 to every anchor is in neither row.
  - `recs_streaming_boost`: two candidates equally near; the one streaming on the person's service ranks first; `watch.mine` is true for it.
  - `recs_media_mix`: a person with only TV logs gets a safe row that is mostly TV when TV candidates exist.
  - `recs_popular_when_too_little`: a person with 2 positive anchors gets `{"row":"popular"}` from `get_my_picks('home')`, with no logged titles in it, and `get_my_picks('bold')` returns an empty `picks` array with `row = 'bold'`.
  - `recs_popular_falls_back_to_titles`: with `recs_pool` emptied, the popular row comes from `titles` and still excludes seen titles.
  - `recs_tapped_pick_survives_rebuild`: `tap_pick` then `recs_build` keeps that row; an untapped one can be replaced.
  - `recs_needs_build_and_users_to_build`: a person with no ratings → `needs_build` false; after 3 favorites → true and (once they have read picks) listed by `recs_users_to_build`; after `recs_build` → false and not listed; `recs_claim_kick` true then false within 10 minutes.
  - `more_like_this_rows`: for a fingerprinted title, returns nearest pool titles, never itself; signed in, drops the viewer's logged and `already_seen` titles but keeps `not_interested` ones.
  - `more_like_this_empty_without_fingerprint`: a title without a fingerprint returns no rows.
  - `recs_build_locked`: `authenticated` can't execute `recs_build`, `recs_users_to_build` or `recs_claim_kick`; user B can't read user A's `recs_picks`.
- [ ] **Step 2: Run it and watch it fail.** Run: `pnpm exec supabase test db supabase/tests/recs_picks.test.sql`. Expected: FAIL.
- [ ] **Step 3: Append the table and functions** to the migration, as described above.
- [ ] **Step 4: Apply and rerun.** Expected: PASS. Then the full suite (`pnpm exec supabase test db`).
- [ ] **Step 5: Regenerate types and commit:** `feat(db): choose and read recommendation picks, More like this`.

### Task 3: Measuring the win, the staff panel data, and the data download

**Files:**
- Modify: `supabase/migrations/20261215000000_recommendations.sql` (append)
- Create: `supabase/tests/recs_measure.test.sql`
- Regenerate: `packages/db/src/database.types.ts`

**Interfaces:**
- Consumes: Task 2's `get_my_picks`, `tap_pick`; Task 1's `mark_pick`.
- Produces:
  - Table `recs_history(user_id uuid → profiles cascade, title_id → titles cascade, row_kind text check in ('safe','bold'), method text not null, first_shown_at timestamptz not null, tapped_at timestamptz, dismissed text check in ('not_interested','already_seen'), pk (user_id, title_id, row_kind))`; RLS on, no policies (written only by `security definer` functions).
  - `get_my_picks` now inserts a history row (`on conflict do nothing`) for each safe/bold pick it returns. Popular picks are not recorded.
  - `tap_pick` also sets `recs_history.tapped_at` (first tap only); `mark_pick` also sets `dismissed` on the caller's history rows for that title.
  - `recs_stats() returns jsonb` (authenticated, raises `not_staff` unless `public.is_staff()`): `{ "safe": { "30": S, "90": S }, "bold": { ... } }` where `S = { shown, tapped, not_interested, already_seen, wins, misses, still_open }`, counting history rows with `first_shown_at` in the window. Win/miss/still open as in Global Constraints.
  - `export_my_data()` gains `pick_marks` (`[{title, mark, created_at}]` with title as `{media_type, tmdb_id, name}`) and `picks_shown` (`[{title, row, first_shown_at, tapped_at, dismissed}]`). Copy the latest definition (in `20261211000001_moderation.sql`; check no later migration redefines it) and add only these two keys.
- [ ] **Step 1: Write the failing pgTAP file** with tests:
  - `recs_history_records_shown`: `get_my_picks('home', 5)` creates 5 history rows with `first_shown_at` set; a second call doesn't change `first_shown_at`.
  - `recs_win_counts`: with history rows back-dated, a pick logged 10 days after being shown with rating 4 is a win; rating 3 is a miss after 60 days; an imported log (`source = 'import'`) doesn't count; a pick shown 20 days ago with no log is still open; a pick shown 70 days ago with no log is a miss; tapped and dismissed counts match.
  - `recs_stats_staff_only`: a non-staff user gets `not_staff`; a staff user gets the shape above; the result contains no user ids or usernames (assert the JSON text doesn't contain the test user's id).
  - `recs_export_includes_marks`: `export_my_data()` has `pick_marks` and `picks_shown` for the caller only, and all previous keys still exist.
- [ ] **Step 2: Run it and watch it fail.** Expected: FAIL.
- [ ] **Step 3: Append the table and function changes** (`create or replace` for `get_my_picks`, `tap_pick`, `mark_pick`, `export_my_data`).
- [ ] **Step 4: Apply, rerun (PASS), run the full DB suite** (including the existing export tests).
- [ ] **Step 5: Regenerate types and commit:** `feat(db): measure recommendation wins, staff stats, export`.

### Task 4: Server code for the `recs` function (packages/catalog)

**Files:**
- Modify: `packages/catalog/src/tmdb.ts` (add `extras`), `packages/catalog/src/types.ts`, `packages/catalog/src/index.ts`
- Create: `packages/catalog/src/fingerprint.ts`, `packages/catalog/src/openai.ts`, `packages/catalog/src/handlers/recs.ts`
- Create tests: `packages/catalog/src/fingerprint.test.ts`, `packages/catalog/src/openai.test.ts`, `packages/catalog/src/handlers/recs.test.ts`; extend `packages/catalog/src/tmdb.test.ts`, `packages/catalog/src/handlers/fakes.ts`

**Interfaces:**
- Consumes: Task 1-2 SQL functions (through `RecsDb`), `secretsMatch` and `pooled`-style concurrency from `handlers/refresh.ts` (export `pooled` from there rather than copying it).
- Produces:
  - `Tmdb.extras(media: MediaType, tmdbId: number): Promise<TitleExtras | null>` — one request: movie `/movie/{id}` with `append_to_response=keywords,credits,watch/providers`; TV `/tv/{id}` with `append_to_response=keywords,aggregate_credits,watch/providers`. null when TMDB says `adult`.
  - `type TitleExtras = { media: MediaType; tmdbId: number; name: string; year: number | null; genres: string[]; overview: string | null; tagline: string | null; keywords: string[]; originCountries: string[]; originalLanguage: string | null; makers: string[] /* directors, or creators for TV */; cast: string[] /* first 5 by order */; availability: { providerId: number; providerName: string; kind: "stream" | "rent" | "buy"; displayPriority: number }[] /* US only; TMDB flatrate, free and ads → stream */ }`
  - `fingerprintText(e: TitleExtras): string` — exactly these lines, skipping empty ones: `{name} ({year})`, `Movie` or `TV series`, `Genres: a, b`, `Keywords: a, b` (first 20), `Directed by a, b` (movie) / `Created by a, b` (TV), `Starring a, b, c`, `Original language: xx`, `Country: XX, YY`, `{tagline}`, `{overview}`; joined with `\n`, at most 2,000 characters.
  - `createEmbedder(options: { apiKey: string; fetch?: typeof fetch; timeoutMs?: number /* 20000 */; sleep?: (ms) => Promise<void> }): Embedder` with `Embedder.embed(texts: string[]): Promise<number[][]>` — POST `https://api.openai.com/v1/embeddings` `{ model: "text-embedding-3-small", input: texts, dimensions: 512 }`; one retry after a 429 or 5xx (honoring `retry-after`, capped at 10 s); throws `EmbedError(status)` otherwise; results returned in input order (sort by `index`).
  - `type RecsDb = { poolAdd(titleIds: number[]): Promise<number>; upsertStubs(stubs: CatalogStub[]): Promise<number[]>; extrasTodo(max: number, userId?: string): Promise<{ titleId: number; media: MediaType; tmdbId: number }[]>; upsertExtras(rows: ExtrasRow[]): Promise<number>; fingerprintTodo(max: number, userId?: string): Promise<{ titleId: number; text: string }[]>; storeFingerprints(rows: { titleId: number; textMd5: string; embedding: number[] }[], model: string): Promise<number>; usersToBuild(max: number): Promise<string[]>; build(userId: string): Promise<number>; claimKick(userId: string): Promise<boolean> }` where `ExtrasRow` is the jsonb shape of `recs_extras_upsert`.
  - `RECS_POOL_LISTS`: movie `/movie/top_rated` pages 1-100, TV `/tv/top_rated` pages 1-50, `/movie/popular` and `/tv/popular` pages 1-20, `/movie/now_playing` and `/tv/on_the_air` pages 1-3 so new releases join (Claude's call: roughly 4,000-5,000 titles). Already-pooled titles are cheap to re-add; the cursor restarts at page 0 each night, and a night that runs out of hops just continues from the start the next night.
  - `handleRecsNightly(deps: { tmdb: Tmdb | null; db: RecsDb; embedder: Embedder | null; now: () => number; budgetMs: number }, state: { hop: number; poolPage: number }): Promise<{ next: { hop: number; poolPage: number } | null; done: { pool: number; extras: number; fingerprints: number; built: number } }>` — in order, until the budget runs out: (1) pool lists from `state.poolPage` (a cursor over all list pages; stubs via `upsertStubs`, then `poolAdd`); (2) extras in batches of 40 (4 TMDB requests at once); (3) fingerprints in batches of 100 (skipped when `embedder` is null); (4) `usersToBuild(50)` then `build` each. Returns `next` when work is left and `hop < 40`; returns `next = null` when a whole run made no progress (nothing added, fetched, fingerprinted or built).
  - `handleRecsKick(deps, userId: string): Promise<{ status: 200 | 429; body: { state: "built" | "recent"; built?: number } }>` — `claimKick`; if refused, 429 `recent`; else extras for `extrasTodo(30, userId)` (skipped when `tmdb` is null, as in CI), fingerprints for `fingerprintTodo(100, userId)` (skipped when `embedder` is null), then `build(userId)`. A failing TMDB or OpenAI call is logged and skipped, never stopping the build.
  - MD5 is computed in TypeScript (`textMd5(text)`, hex) and must equal Postgres `md5(text)` for UTF-8 input; use a small pure MD5 (no Node-only `crypto`, so it runs in Deno and vitest).
- [ ] **Step 1: Write failing tests:**
  - `tmdb.test.ts` → `extras maps a movie` (fixture JSON with keywords, credits, `watch/providers.results.US` having flatrate + rent + buy, `production_countries`): keywords, makers = directors, cast first 5, availability kinds, `originCountries`; `extras maps a show` (keywords under `results`, `created_by`, `origin_country`, `aggregate_credits`); `extras returns null for adult`.
  - `fingerprint.test.ts` → exact text for a full movie and a sparse show (missing lines skipped); 2,000-character cap; `textMd5("Amélie")` equals the known Postgres value `select md5('Amélie')` (put the hex in the test).
  - `openai.test.ts` → sends model, `dimensions: 512` and the bearer key; returns vectors in input order when the API returns them shuffled; retries once on 429; throws `EmbedError` on 401 without retry; times out.
  - `handlers/recs.test.ts` (fake `RecsDb`, fake TMDB, fake embedder) → `nightly runs pool, extras, fingerprints, builds in order`; `nightly skips fingerprints without an embedder`; `nightly hands on a cursor when the budget runs out`; `chain stops when a run makes no progress`; `chain stops at hop 40`; `kick is refused within 10 minutes` (claimKick false → 429, nothing else called); `kick builds only the caller` (extrasTodo/fingerprintTodo/build all called with that user id only).
- [ ] **Step 2: Run and watch them fail.** Run: `pnpm --filter @screenbuff/catalog test`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run tests and typecheck** (`pnpm --filter @screenbuff/catalog test`, `pnpm --filter @screenbuff/catalog typecheck`). Expected: PASS, 0 errors.
- [ ] **Step 5: Commit:** `feat(catalog): recommendation pool, fingerprints and nightly handler`.

### Task 5: The `recs` Edge Function, nightly workflow and deploy

**Files:**
- Create: `supabase/functions/recs/index.ts`, `supabase/functions/recs/deno.json` (copy `catalog-refresh/deno.json`), `supabase/functions/_shared/recs-db.ts`
- Create: `.github/workflows/recs-nightly.yml`
- Modify: `supabase/config.toml` (`[functions.recs] verify_jwt = false`), `.github/workflows/deploy-db.yml`

**Interfaces:**
- Consumes: Task 4 handlers; `catalogDbFromEnv`'s `upsertStubs`, `serviceClientFromEnv` and `userIdFromToken` from `_shared/import-db.ts`.
- Produces: `POST /functions/v1/recs`:
  - With `x-cron-secret` (= `CATALOG_CRON_SECRET`): answers `202 {state:"accepted"}` at once and runs `handleRecsNightly` in the background (`EdgeRuntime.waitUntil`) for `RECS_BUDGET_MS` (default 100 s, clamped 5-140 s); body `{hop, poolPage}` (empty = a new night: hop 0, page 0); calls itself with `next` like `import` does.
  - With a user's bearer token (no secret): runs `handleRecsKick` for that user **synchronously** and returns its status and body (so the app can refetch picks right after). Invalid token → 401.
  - Other methods 405; OPTIONS with `CORS_HEADERS`.
  - `embedder` is null when `OPENAI_API_KEY` is unset.
- [ ] **Step 1: Write `_shared/recs-db.ts`** implementing `RecsDb` with the service-role client (rpc names from Tasks 1-2; `upsertStubs` reuses `catalogDbFromEnv`).
- [ ] **Step 2: Write `recs/index.ts`** following `import/index.ts`'s structure (header comment explaining the two callers, budget, chaining, and that it never logs secrets or user ids).
- [ ] **Step 3: Add the workflow** `recs-nightly.yml`: cron `30 10 * * *` (after `catalog-refresh`), plus `workflow_dispatch`; same shape as `import-worker.yml` (curl with `--max-time 30`, secret through `env`).
- [ ] **Step 4: Update `deploy-db.yml`**: the secrets step writes `OPENAI_API_KEY=…` too when that GitHub secret is set (warn `OPENAI_API_KEY isn't set in GitHub; recommendations won't make new fingerprints` when it isn't, but still copy the other two); add `recs` to the `functions deploy` list.
- [ ] **Step 5: Check locally.** `pnpm exec supabase functions serve` is not needed: run `pnpm exec supabase start`, then `curl -X POST -H "x-cron-secret: <local secret from supabase/functions/.env>" http://127.0.0.1:54321/functions/v1/recs` and expect `202`; then sign in a seeded test user (as the e2e helpers do), kick with their token, expect `200 {"state":"built"}` and a second kick `429 {"state":"recent"}`. Never print the secret or the TMDB token: read the secret into a shell variable with `grep … | cut -d= -f2-` without echoing it.
- [ ] **Step 6: Commit:** `feat(functions): recs function, nightly workflow and deploy`.

### Task 6: Shared app helpers (packages/db)

**Files:**
- Create: `packages/db/src/recs.ts`, `packages/db/src/recs-names.ts`, `packages/db/src/recs.test.ts`
- Modify: `packages/db/src/index.ts`, `packages/db/src/gate.ts` (+ its test)

**Interfaces:**
- Consumes: Task 2-3 RPCs; the `recs` function.
- Produces:
  - Types `PickRowKind = "safe" | "bold" | "popular"`, `Pick` (camelCase of the `get_my_picks` pick object, with `title: TitleCard`, `anchor: { id; name; mediaType; tmdbId } | null`, `reasonKind`, `feeling`, `differences`, `watch`), `PicksResult = { row: PickRowKind; needsBuild: boolean; picks: Pick[] }`, `HiddenPick`, `RecsStats`.
  - `getMyPicks(client, row: "home" | "bold", limit?: number): Promise<PicksResult>`
  - `markPick(client, titleId: number, mark: "not_interested" | "already_seen"): Promise<void>`, `unmarkPick(client, titleId)`, `getHiddenPicks(client): Promise<HiddenPick[]>`, `tapPick(client, titleId, row: PickRowKind)` (does nothing for `popular`), `getMoreLikeThis(client, titleId): Promise<TitleCard[]>`, `getRecsStats(client): Promise<RecsStats>`.
  - `kickPicks(client): Promise<"built" | "recent" | "failed">` — `client.functions.invoke("recs", { body: {} })`; never throws.
  - `pickReason(pick: Pick): string` and `watchLabel(watch: Pick["watch"]): string` with the exact copy in Global Constraints. Difference phrases: `media:movie` → `as a film`, `media:tv` → `as a series`, `decade:1990` → `from the 1990s`, `country:KR` → `from South Korea`, `language:ko` → `in Korean`, `genre` → `in a different genre`. Two phrases join with ` and `. A code whose country or language isn't in `recs-names.ts` is dropped; a `feeling`/`difference` pick left with no phrase falls back to `Because you loved {Title}`.
  - `recs-names.ts`: `COUNTRY_NAMES` (ISO 3166 alpha-2 → name; the 40 most common TMDB origin countries, e.g. `US` → `the US`, `GB` → `the UK`, `KR` → `South Korea`) and `LANGUAGE_NAMES` (ISO 639-1 → name; the 30 most common).
  - `winRateText(s: { wins: number; misses: number }): string` → `—` when `wins + misses = 0`, else a whole percent like `42%`.
  - `gate.ts`: `/for-you` added to `PROTECTED`.
- [ ] **Step 1: Write failing tests** in `recs.test.ts`: `pickReason` for each kind (including the exact strings `Because you loved Breaking Bad`, `Same slow-burn revenge as Breaking Bad, as a film`, `Like Breaking Bad, but from South Korea and from the 1990s`, `Popular right now`), unknown country dropped, all-unknown falls back to `Because you loved …`; `watchLabel` for mine/stream/rent/buy/null; `winRateText` for 0/0, 1/2, 2/1; `getMyPicks` maps the RPC JSON (fake client); `kickPicks` returns `recent` on a 429 and `failed` on a thrown error. In `gate.test.ts`: signed-out `/for-you` → `/sign-in`.
- [ ] **Step 2: Run and watch them fail.** Run: `pnpm --filter @screenbuff/db test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests and typecheck.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(db): recommendation helpers and reason wording`.

### Task 7: Shared UI pieces (packages/ui)

**Files:**
- Create: `packages/ui/src/components/PickCard.tsx`, `PickRow.tsx`, `JustWatchCredit.tsx`, `RecsStatsPanel.tsx`, `HiddenPickRow.tsx`
- Modify: `packages/ui/src/index.ts`; tests in `packages/ui/src/recs.test.tsx`

**Interfaces:**
- Produces (props only; no `packages/db` imports):
  - `PickCard { title: string; year: number | null; kind: "film" | "tv"; imageUrl?: string | null; reason: string; watchLabel: string; onPress: () => void; onNotInterested: () => void; onAlreadySeen: () => void; busy?: boolean }` — poster (`Poster` size `md`), title, year, reason (2 lines max), watch label, then the two small secondary buttons with the screen-reader labels from Global Constraints. Works with bigger text (no fixed heights on text).
  - `PickRow { heading: string; intro?: string; items: (PickCardProps & { key: string })[]; footer?: ReactNode }` — heading (role heading), optional intro line, horizontal scroll of cards, then `footer` (the bolder link) and `<JustWatchCredit />`.
  - `JustWatchCredit` — the exact credit sentence, caption size, muted.
  - `HiddenPickRow { title: string; year: number | null; markLabel: string; onUndo: () => void; busy?: boolean }` — button `Undo` with label `Undo for {Title}`.
  - `RecsStatsPanel { stats: { safe: Window2; bold: Window2 }; winRate: (s) => string }` where `Window2 = { "30": Counts; "90": Counts }` and `Counts = { shown; tapped; not_interested; already_seen; wins; misses; still_open }` — two sections (`Safe picks`, `Bold picks`), each a small table with the column names and windows from Global Constraints.
- [ ] **Step 1: Write failing tests** (`@testing-library/react`, like `stats.test.tsx`): PickCard shows reason and watch label and fires each callback; buttons have the exact accessible names; PickRow renders the heading, intro and credit; HiddenPickRow's `Undo for The Quiet Ferry`; RecsStatsPanel shows `—` through `winRate` for empty counts and the column names.
- [ ] **Step 2: Run and watch them fail.** Run: `pnpm --filter @screenbuff/ui test`. Expected: FAIL.
- [ ] **Step 3: Implement**, reusing `Poster`, `Button` (`variant="secondary"`), `Body`, `Heading`, tokens.
- [ ] **Step 4: Run tests, typecheck and lint.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat(ui): pick cards, picks row, JustWatch credit, stats panel`.

### Task 8: Website screens

**Files:**
- Create: `apps/web/app/home/PicksSection.tsx`, `apps/web/app/for-you/page.tsx`, `apps/web/app/for-you/ForYouView.tsx`, `apps/web/app/settings/hidden-picks/page.tsx`, `apps/web/app/settings/hidden-picks/HiddenPicksView.tsx`, `apps/web/app/admin/RecsPanel.tsx`, `apps/web/e2e/recs.spec.ts`
- Modify: `apps/web/app/home/page.tsx`, `apps/web/app/home/HomeView.tsx`, `apps/web/app/settings/account/AccountSettings.tsx`, `apps/web/app/admin/page.tsx`, `apps/web/app/admin/AdminView.tsx`, the movie and TV page loaders and `apps/web/app/components/TitlePage.tsx`, the import screen (kick on finish), `packages/analytics/src/index.ts`, `docs/analytics/tracking-plan.md`

**Interfaces:**
- Consumes: Task 6 helpers, Task 7 components.
- Produces: analytics events `pick_tapped` (`row`: `safe`|`bold`|`popular`|`more_like_this`; `media`: `movie`|`tv`), `pick_dismissed` (`row`; `mark`: `not_interested`|`already_seen`), `pick_undone` (`mark`), `bolder_opened`. No title names.

Behavior:
- Home: `getMyPicks(client, "home")` loads in `page.tsx`'s `section(...)` (not a "main" section: failing hides the row only). `PicksSection` sits right under the heading, above `Your recent logs`. Heading `Picked for you` (or `Popular right now` with the intro line); footer link `Want something bolder?` → `/for-you`, only when `row = "safe"`. Tapping a card: `tapPick` (not awaited), track `pick_tapped`, go to the title page. Not interested / Already seen: remove the card at once, `markPick`, track, then refetch `getMyPicks` so the next pick fills in; on failure put the card back and show `Something went wrong. Try again.` If `needsBuild`, call `kickPicks` once after the page shows, then refetch once when it answers `built`.
- `/for-you`: signed-in only (gate), heading `Something different`, the bold picks as a wrapping grid of `PickCard`s (same buttons), credit at the bottom; when empty, `EmptyState` `Nothing bold yet` with `Rate a few more titles and check back tomorrow.`; tracks `bolder_opened`.
- Title pages: `getMoreLikeThis` in the server loader (failure → empty); a `PosterRow` titled `More like this` near the bottom when it has titles; taps track `pick_tapped` with `row: "more_like_this"`.
- Settings: `Hidden from picks` link in Account settings (after `Edit profile`) → `/settings/hidden-picks` listing `HiddenPickRow`s; Undo calls `unmarkPick`, removes the row, tracks `pick_undone`; empty text from Global Constraints.
- Admin: third tab `Recommendations` showing `RecsStatsPanel` from `getRecsStats` (loaded only when the tab opens; error → `We couldn't load this right now.`).
- Import: when the import screen sees the job become `done`, call `kickPicks` (not awaited).
- [ ] **Step 1: Write the failing e2e** `apps/web/e2e/recs.spec.ts`:
  - `home_shows_popular_then_hides`: a new user (`newUserAtHome`) sees `Popular right now` with the seeded pool title `The Quiet Ferry`, whose card says `On Netflix`, and `Lantern Season`, whose card says `Not streaming`; `Not interested` on `The Quiet Ferry` removes it; `/settings/hidden-picks` lists it as `Not interested`; `Undo` removes it from the list; back on Home it shows again.
  - `title_page_more_like_this`: `/movie/900000001-the-long-intermission` shows `More like this` with `The Quiet Ferry` first.
  - `personal_picks_after_rating`: a new user logs `The Long Intermission` 5 stars, `Amélie Rêve` 4.5 stars and `Harbor Lights` (show) 4 stars, returns to Home, and within 15 s sees `Picked for you` with `Because you loved The Long Intermission` on `The Quiet Ferry` (the kick builds with the seeded fingerprints; no OpenAI needed). `Want something bolder?` opens `Something different`.
  - `for_you_requires_sign_in`: signed out, `/for-you` redirects to `/sign-in`.
- [ ] **Step 2: Run and watch it fail.** From `apps/web`: `pnpm exec playwright test recs --workers=2 --reporter=line`. Expected: FAIL.
- [ ] **Step 3: Implement the screens and events** (tracking plan rows for the four events).
- [ ] **Step 4: Run** web unit tests, typecheck, lint, then `pnpm exec playwright test recs onboarding catalog stats-share --workers=2 --reporter=line` (Home and title pages changed). Expected: PASS.
- [ ] **Step 5: Commit:** `feat(web): picks on Home, Something different, More like this, Hidden from picks, staff panel`.

### Task 9: Phone screens

**Files:**
- Create: `apps/mobile/components/home/PicksSection.tsx`, `apps/mobile/app/for-you.tsx`, `apps/mobile/app/settings/hidden-picks.tsx`, `apps/mobile/.maestro/recommendations.yaml`
- Modify: `apps/mobile/app/(tabs)/home.tsx`, `apps/mobile/components/TitleScreen.tsx`, `apps/mobile/app/settings/account.tsx`, `apps/mobile/app/admin/index.tsx`, the phone import screen (kick on finish)

**Interfaces:**
- Consumes: the same helpers and components as Task 8; `supabase()` from `apps/mobile/lib/supabase`.
- Produces: the same behavior, copy and analytics events as Task 8 on the phone. `Hidden from picks` button in Account settings right after `Edit profile`. `for-you` is reached from the Home link (`router.push("/for-you")`).
- [ ] **Step 1: Write the Maestro flow** `recommendations.yaml`: new user (as in `edit_profile.yaml`), skip setup; Home shows `Popular right now` and `The Quiet Ferry`; tap `Not interested in The Quiet Ferry`; it disappears; Settings → Account → `Hidden from picks` shows `The Quiet Ferry`; tap `Undo for The Quiet Ferry`; `Nothing hidden.…` shows.
- [ ] **Step 2: Implement the screens.**
- [ ] **Step 3: Run** `pnpm --filter mobile typecheck`, `lint`, `test`. Expected: 0 errors, PASS. (The Maestro flow runs in CI's `mobile-e2e`.)
- [ ] **Step 4: Commit:** `feat(mobile): picks on Home, Something different, More like this, Hidden from picks, staff panel`.

### Task 10: Docs

**Files:**
- Modify: `docs/runbook.md` (new section "Recommendations (piece 6)"), `docs/launch-test-checklist.md`, `CLAUDE.md` (status line), `docs/analytics/tracking-plan.md` (if not done in Task 8)

- [ ] **Step 1: Runbook section**, plain language: what runs when (nightly `recs-nightly` 10:30 UTC after `catalog-refresh`; the first nights fill the pool over several chained runs); where the OpenAI key lives (GitHub secret `OPENAI_API_KEY`, copied by `deploy-db`; the $10 hard monthly cap in the OpenAI project); what it costs; how to run it by hand (Actions → recs-nightly → Run workflow); what "no fingerprints" looks like (Home shows `Popular right now` for everyone) and what to check (the secret, the function logs, OpenAI usage page); the win-rate panel; how to tune (constants at the top of `recs_build`); JustWatch credit requirement; "For Claude / developers" with table and function names.
- [ ] **Step 2: Launch checklist**: a Recommendations section: personal picks after rating a few titles; `Because you loved …` is honest; Not interested / Already seen fill the gap and appear in Hidden from picks with Undo; bolder page; More like this signed out and signed in; picks never include something you logged; where-to-watch labels match real availability; the staff panel shows totals only; after an import, picks become personal within a minute.
- [ ] **Step 3: CLAUDE.md** status: piece 6 built, pending merge, with the plan path.
- [ ] **Step 4: Commit:** `docs: recommendations`.
