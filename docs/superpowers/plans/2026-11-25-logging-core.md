# Logging Core Implementation Plan (Piece 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The core loop works on the website and the phone app: **find a movie or show → rate it in your own words → see what others think.** That covers search, movie, show and person pages, logging (date, half-star rating, review, rewatch, like, spoiler tag), whole-show reviews with a ranked Top 5 episodes, community ratings and fan-ranked Best Episodes, Five Favorites, a diary, optional episode check-off, and the first-time setup (favorites + streaming services).

**Architecture:** We keep our own copy of the TMDB catalog in Postgres (titles, seasons, episodes, people, credits). It fills itself: a nightly job loads trending and popular titles, and opening or searching for anything else fetches it from TMDB on demand. Only two Supabase Edge Functions ever talk to TMDB or write the catalog, so the TMDB key and the database's master key stay on Supabase's servers and never reach Vercel or the phone app. Everything else (logs, Top 5s, favorites) is normal tables protected by row-level security, plus a few SQL functions for things that must be atomic or that aggregate private users anonymously.

**Tech Stack:** Everything from piece 1, plus Supabase Edge Functions (Deno), Postgres `pg_trgm` + `unaccent` for typo-tolerant search, TMDB API v3, and a GitHub Actions scheduled workflow for the nightly refresh.

**Spec:** `docs/superpowers/specs/2026-11-10-marquee-design.md` (§1 north star, §4 Logging & reviewing, Discovery, First-time experience; §5; §10 US-only; §11 Privacy, Shows still airing). Visual source of truth: `docs/design/system/` (components `media/`, `top5/`, `lists/DiaryRow`, `stats/RatingHistogram`; flows in `ui_kits/mobile` and `ui_kits/web`).

**Not in this piece (on purpose):** where to stream, showtimes and box office on title pages (piece 8; the streaming-services *picker* is here because setup needs it), watchlist, lists, follows, feed and comments (piece 3), import (piece 4; setup skips that step for now), AI moderation and spoiler auto-detection (piece 5; reviews go public unscreened until then, which is fine before launch), recommendations (6), share cards, stats and SEO polish (7). Searching users and lists comes with piece 3.

## Decisions Claude made (Tyler can override any of them)

1. **A title's URL is its TMDB number plus a readable name:** `/movie/693134-dune-part-two`, `/tv/1396-breaking-bad`, `/person/17419-bryan-cranston`. A wrong or old name in the URL redirects to the right one.
2. **Movies can be logged many times** (each viewing is a diary entry; rewatches count). **A show has one living review per person** that they keep editing, with "watched through season N" and the Top 5 attached (spec §11). Optional season reviews are separate entries.
3. **A rating is required to save a log** (the design's Save button needs one); the review is always optional.
4. **The community score counts each person once:** their latest rating of a movie, or their show review's rating. Private accounts' ratings count anonymously; their reviews are hidden from everyone else.
5. **Best Episodes ranking:** an episode earns 5 points for a #1 pick down to 1 point for #5. The list is ordered by points, and the bar shows the share of all Top 5s that include the episode (the design's "71%").
6. **You can't like your own review.**
7. **Setup after choosing a username:** pick a few favorites → pick streaming services → Home. Both steps can be skipped. Import joins in piece 4.

## Before you start (Claude, one-time)

- Copy `G:\Marquee\.claude\worktrees\marquee-kickoff-7a5ef6\.env.local` into this worktree. It holds `TMDB_READ_ACCESS_TOKEN`. Never print the value. Copy just that line into `supabase/functions/.env` (git-ignored) so local Edge Functions can read it.
- **TMDB licence reminder:** the free key is fine for building and testing. Before the public launch, the LLC needs the TMDB commercial plan (see the private pricing notes (`G:\Screenbuff-private\business\data-pricing-research.md`, outside the repo)).

## Global Constraints

- Everything from the Foundation plan's Global Constraints still applies (single `APP_NAME`, strict TypeScript, Windows + Linux scripts, RLS on every table, warm copy, no personal data in analytics, 44pt tap targets with accessible labels, `country_code` defaults to `'US'`).
- **The TMDB token exists only as a Supabase Edge Function secret** (`TMDB_READ_ACCESS_TOKEN`). It never goes in Vercel, in the mobile app, or in any `NEXT_PUBLIC_`/`EXPO_PUBLIC_` variable.
- **Only the Edge Functions (service role) write catalog tables.** `anon` and `authenticated` get `select` only.
- **TMDB attribution** is shown in the web footer and on mobile Settings → About: the TMDB logo plus the exact text "This product uses the TMDB API but is not endorsed or certified by TMDB."
- Images load straight from TMDB's image server: `https://image.tmdb.org/t/p/{size}{path}`. Sizes used: posters `w185` (grids), `w342` (rows), `w500` (hero); backdrops `w1280`; people `w185`; episode stills `w300`.
- Adult titles (`adult: true` on TMDB) are never stored or shown.
- US region: TMDB requests use `language=en-US` and `region=US`/`watch_region=US`; certifications are the US ones.
- Ratings are half-stars from 0.5 to 5.0. Reviews are ≤ 20,000 characters, Top 5 notes ≤ 140, show "watched through season" ≥ 1.
- Analytics never includes search text, review text or titles. Event names and details exactly as in `docs/analytics/tracking-plan.md` § Finding and logging and § First-time setup.
- Visual specs come from `docs/design/system/`; don't invent new components where the design has one. The design files say "Marquee"; the name comes from `APP_NAME`.
- Copy that appears in tests is fixed exactly as written in this plan.

## Review Focus

1. **Someone logs the same movie three times.** The community score and rating chart must count them once, using their latest rating → Task 4 `rating_summary_counts_each_person_once`.
2. **Typos and accents in search:** "amelie" must find "Amélie", "brekaing bad" must find "Breaking Bad" → Task 2 `search_titles_ignores_accents` and `search_titles_tolerates_typos`.
3. **Very long shows** (The Simpsons has 36+ seasons, more than TMDB returns in one request) must get every season and episode → Task 3 `planSeasonRequests_batches_by_20` and Task 6 fixture test.
4. **TMDB is slow, down or rate-limiting us.** Pages for titles we already have keep working from our copy; a brand-new title shows "We couldn't load this right now. Try again in a minute." instead of crashing → Task 6 `ensure_title_serves_cache_when_tmdb_fails` and `ensure_title_unknown_when_tmdb_fails`.
5. **TMDB renumbers or removes an episode that's in someone's Top 5.** Re-syncing must never delete an episode a Top 5 points to → Task 2 `catalog_upsert_keeps_missing_episodes`.

---

### Task 1: Housekeeping: fix deploy-db, update CLAUDE.md

**Files:**
- Modify: `.github/workflows/deploy-db.yml` (the python URL-encode line)
- Modify: `CLAUDE.md` (Next steps)

**Interfaces:** none.

- [ ] **Step 1:** In the encode step, change `os.environ["SUPABASE_DB_PASSWORD"]` to `os.environ["SUPABASE_DB_PASSWORD"].strip()`. The saved secret most likely has a stray newline or space.
- [ ] **Step 2:** Rewrite CLAUDE.md "Next steps": Foundation is done and live; piece 2 is in progress with this plan; the remaining pieces are 3–10. Keep the business items (domain, LLC, TMDB commercial plan).
- [ ] **Step 3: Commit** `fix(deploy-db): ignore stray whitespace in the database password; docs: next steps`
- [ ] **Step 4 (after this PR merges):** `gh workflow run deploy-db.yml --repo TB815/screenbuff --ref main`, then `gh run watch`. Expected: green (the push no-ops). If it still fails with "password authentication failed", stop and ask Tyler to reset the database password in Supabase and paste it into the GitHub secret again.

### Task 2: Catalog tables and typo-tolerant search

**Files:**
- Create: `supabase/migrations/20261126000000_catalog.sql`
- Modify: `supabase/seed.sql` (fixture catalog)
- Test: `supabase/tests/catalog.test.sql`

**Interfaces:**
- Produces tables (all have RLS: `select` for `anon, authenticated`; no write policies or grants):
  - `titles`: `id bigint identity pk`, `media_type text check in ('movie','tv')`, `tmdb_id int`, unique `(media_type, tmdb_id)`, `name text not null`, `original_name text`, `slug text not null`, `overview text`, `tagline text`, `release_date date` (first air date for TV), `last_air_date date`, `status text`, `runtime_minutes int`, `genres text[] not null default '{}'`, `poster_path text`, `backdrop_path text`, `trailer_youtube_key text`, `original_language text`, `certification text`, `popularity real not null default 0`, `number_of_seasons int`, `budget bigint`, `revenue bigint`, `details_synced_at timestamptz` (null = stub with just name/poster/year), `created_at`, `updated_at`, and `search_text text generated always as (immutable_unaccent(lower(name || ' ' || coalesce(original_name, '')))) stored` with a GIN `gin_trgm_ops` index.
  - `seasons`: `id bigint identity pk`, `title_id fk on delete cascade`, `season_number int`, unique `(title_id, season_number)`, `name`, `overview`, `air_date`, `poster_path`, `episode_count int`.
  - `episodes`: `id bigint identity pk`, `tmdb_id int unique`, `title_id fk cascade`, `season_id fk cascade`, `season_number int`, `episode_number int`, `name text`, `overview`, `air_date date`, `runtime_minutes int`, `still_path text`, `removed_at timestamptz null`.
  - `people`: `id bigint identity pk`, `tmdb_id int unique`, `name`, `slug`, `profile_path`, `known_for_department`, `biography`, `birthday date`, `deathday date`, `popularity real`, `details_synced_at`, `search_text` (same generated pattern + index).
  - `credits`: `title_id fk cascade`, `person_id fk cascade`, `kind text check in ('cast','crew')`, `role text` (character name or job), `department text`, `sort_order int`; pk `(title_id, person_id, kind, role)`.
  - `catalog_lists`: `list_key text check in ('trending_week','now_playing','upcoming','on_the_air','popular_movies','popular_tv')`, `position int`, `title_id fk cascade`; pk `(list_key, position)`.
  - `streaming_providers`: `id int pk` (TMDB provider id), `name`, `logo_path`, `display_priority int`, `country_code char(2) default 'US'`.
- Produces `immutable_unaccent(text) returns text` (immutable SQL wrapper over `extensions.unaccent`, needed for generated columns).
- Produces `search_catalog(q text, max_results int default 20) returns table(kind text, id bigint, media_type text, tmdb_id int, name text, year int, image_path text, score real)`. It is `stable` and callable by `anon, authenticated`. It unaccents and lowercases `q`, matches titles and people where `search_text % q or search_text ilike '%' || q || '%'`, and scores `greatest(similarity, word_similarity(q, search_text)) * (1 + ln(1 + popularity) / 10)`. Highest score first, people mixed in. `q` shorter than 2 characters returns nothing.
- Produces `catalog_upsert(bundle jsonb) returns bigint` (the title's id). Execute is granted to `service_role` only. In one transaction it upserts the title by `(media_type, tmdb_id)`, its seasons, episodes by `tmdb_id`, people by `tmdb_id`, and *replaces* that title's credits. Episodes in the database but missing from the bundle get `removed_at = now()` and are never deleted; an episode that comes back gets `removed_at = null`. Rows with `adult = true` in the bundle are skipped. The bundle's JSON shape is the `CatalogBundle` type in Task 3. Also `catalog_upsert_stubs(stubs jsonb) returns setof bigint` (titles and people without details, which never overwrite a row that has `details_synced_at`) and `catalog_replace_list(list_key text, title_ids bigint[])`, both service-role only.
- Seed: fictional fixtures for tests, never real titles: movie **The Long Intermission** (tmdb 900000001, 2026), show **Harbor Lights** (tmdb 900000002, 2 seasons × 6 episodes), movie **Amélie Rêve** (tmdb 900000003), one person **Dana Okafor** (tmdb 900000010) credited as director of both films, and three US providers (`Lantern+`, `Orbit`, `Reelhouse`).

- [ ] **Step 1: Write pgTAP tests**
  - `catalog_public_read`: `anon` can select from every catalog table
  - `catalog_writes_denied`: as `authenticated`, insert into `titles` throws `42501`; `select catalog_upsert('{}')` throws `42501`
  - `search_titles_ignores_accents`: `search_catalog('amelie')` returns *Amélie Rêve* first
  - `search_titles_tolerates_typos`: `search_catalog('harbr lights')` returns *Harbor Lights* first
  - `search_catalog_finds_people`: `search_catalog('okafor')` returns a row with `kind = 'person'`
  - `search_catalog_short_query_empty`: `search_catalog('a')` returns 0 rows
  - `catalog_upsert_replaces_credits`: upserting the same title with one fewer cast member leaves exactly the new cast
  - `catalog_upsert_keeps_missing_episodes`: re-upserting *Harbor Lights* without S1E3 keeps that row with `removed_at` set; a third upsert that includes it again clears `removed_at`
  - `catalog_upsert_skips_adult`: a bundle with `adult: true` inserts nothing
  - `stubs_never_overwrite_details`: a stub for an already-detailed title leaves `overview` unchanged
- [ ] **Step 2: Run `pnpm db:reset && pnpm db:test`.** Expected: the new tests FAIL.
- [ ] **Step 3: Write the migration** (`create extension if not exists pg_trgm` and `unaccent` in schema `extensions`; `set_updated_at` triggers reuse piece 1's function) and the seed fixtures.
- [ ] **Step 4: Run `pnpm db:reset && pnpm db:test`, then `pnpm db:types`.** Expected: all pass.
- [ ] **Step 5: Commit** `feat(db): catalog tables, search, atomic catalog upsert`

### Task 3: `@screenbuff/catalog`: TMDB client and mapping

Plain TypeScript with no Node-only APIs, so the Deno Edge Functions and Vitest both run it. **Relative imports carry the `.ts` extension** (Deno requires it). The tsconfig sets `allowImportingTsExtensions` and `noEmit`.

**Files:**
- Create: `packages/catalog/{package.json,tsconfig.json,eslint.config.mjs}`, `packages/catalog/src/{index.ts,tmdb.ts,map.ts,slug.ts,images.ts,types.ts}`
- Create: `packages/catalog/fixtures/` (TMDB responses, trimmed to the fields we read: a movie, a TV show with 2 seasons, a 36-season show's `/tv/{id}` response, a person with `combined_credits`, `search/multi`, `trending/all/week`, `watch/providers/movie`)
- Test: `packages/catalog/src/{map,slug,images,tmdb}.test.ts`

**Interfaces:**
- Produces:
  - `slugify(name: string): string` lowercases, strips accents, and joins words with `-`, max 80 characters; returns `"untitled"` if nothing is left. `titlePath(t: { media_type: "movie" | "tv"; tmdb_id: number; name: string }): string` → `/movie/900000001-the-long-intermission`. `personPath(p)` → `/person/{tmdb_id}-{slug}`. `parseTitleParam(param: string): { tmdbId: number; slug: string } | null`.
  - `imageUrl(path: string | null, size: "w185" | "w300" | "w342" | "w500" | "w1280"): string | null`
  - `type CatalogBundle = { title: TitleRow; seasons: SeasonRow[]; episodes: EpisodeRow[]; people: PersonRow[]; credits: CreditRow[] }` (row types mirror Task 2's columns, keyed by TMDB ids, not our ids) and `type CatalogStub = { kind: "title" | "person"; media_type?: "movie" | "tv"; tmdb_id: number; name: string; poster_path: string | null; release_date: string | null; popularity: number }`
  - `mapMovie(json): CatalogBundle`. It keeps the top 30 cast by `order`, plus crew with job in `Director, Screenplay, Writer, Story, Novel, Director of Photography, Original Music Composer, Editor`. Certification is the first non-empty US `release_dates` entry. The trailer is the first YouTube video with `type: "Trailer"` and `official: true`, else any YouTube trailer.
  - `mapShow(json, seasons: json[]): CatalogBundle`. Cast comes from `aggregate_credits` (top 30). "Creator" crew comes from `created_by`. The certification is the US `content_ratings`. Season 0 ("Specials") is kept but sorted last.
  - `mapPersonCredits(json): { person: PersonRow; stubs: CatalogStub[]; credits: CreditRow[] }`
  - `mapSearchResults(json): CatalogStub[]` and `mapListResults(json, media?: "movie" | "tv"): CatalogStub[]`. Both drop `adult` results and anything that isn't a movie, show or person.
  - `planSeasonRequests(seasonNumbers: number[]): string[][]` splits season numbers into groups of at most 20 for `append_to_response=season/1,season/2,…`
  - `createTmdb({ token, fetch?, baseUrl? }): Tmdb` with `movie(id)`, `show(id)` (fetches `/tv/{id}` with `aggregate_credits,content_ratings,videos`, then the batched seasons), `person(id)`, `searchMulti(q)`, `list(path, page)`, `providers()`. Every request sends `language=en-US`. It retries once after the `Retry-After` delay on a 429 and throws `TmdbError { status: number }` otherwise. `TmdbError.status === 404` means "TMDB doesn't have it".
- [ ] **Step 1: Write failing tests**
  - `slugify("Amélie Rêve: Part II!")` → `"amelie-reve-part-ii"`; `slugify("!!!")` → `"untitled"`; `parseTitleParam("693134-dune-part-two")` → `{ tmdbId: 693134, slug: "dune-part-two" }`; `parseTitleParam("abc")` → `null`
  - `imageUrl("/x.jpg", "w342")` → `"https://image.tmdb.org/t/p/w342/x.jpg"`; `imageUrl(null, "w342")` → `null`
  - `mapMovie` on the fixture: name, release_date, runtime, genres, certification, trailer key, ≤ 30 cast, director present
  - `mapShow` on the fixture: 2 seasons, every episode has `season_number`, `episode_number` and `tmdb_id`, creator credited
  - `planSeasonRequests_batches_by_20`: seasons 0–36 → 2 groups (20 + 17), with every number appearing exactly once
  - `mapSearchResults` drops an adult result and keeps a person
  - `tmdb` with a fake `fetch`: sends `Authorization: Bearer <token>`; a 429 then 200 returns the 200 body; a 404 throws `TmdbError` with `status: 404`
- [ ] **Step 2: Run `pnpm --filter @screenbuff/catalog test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Fixtures are trimmed copies of real responses, saved once with the local key. Remove anything not mapped.
- [ ] **Step 4: Run tests, `pnpm typecheck`, `pnpm lint`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(catalog): TMDB client and mapping to catalog rows`

### Task 4: Logs, reviews, likes, community ratings

**Files:**
- Create: `supabase/migrations/20261127000000_logs.sql`
- Test: `supabase/tests/logs.test.sql`

**Interfaces:**
- Produces table `logs`:
  - `id bigint identity pk`, `user_id uuid fk profiles on delete cascade`, `title_id fk titles on delete restrict`, `season_id fk seasons null`, `kind text check in ('movie','show','season')`
  - `watched_on date not null default current_date` with `check (watched_on <= current_date + 1)`
  - `rating numeric(2,1) null check (rating between 0.5 and 5 and rating * 2 = trunc(rating * 2))`, `review text null` (≤ 20,000 characters, and blank is stored as null), `contains_spoilers boolean not null default false`, `is_rewatch boolean not null default false`, `liked boolean not null default false`
  - `watched_through_season int null check (>= 1)` (only for `kind = 'show'`), `source text not null default 'app' check in ('app','import')`, `created_at`, `updated_at`
  - A trigger checks that `kind` matches the title's `media_type` (`movie` ↔ movie; `show`/`season` ↔ tv; `season` requires a `season_id` from that show). The error is `log_kind_mismatch`.
  - Partial unique indexes: one `show` log per `(user_id, title_id)`, one `season` log per `(user_id, season_id)`.
- Produces table `log_revisions(log_id fk cascade, rating, review, contains_spoilers, revised_at)`. An update trigger saves the old values whenever `rating` or `review` changes. No select policy (kept, never shown, spec §11).
- Produces table `review_likes(user_id fk profiles cascade, log_id fk logs cascade, created_at, pk (user_id, log_id))`. A trigger rejects liking your own log (`cannot_like_own_review`) or a log with no review (`not_a_review`).
- RLS for `logs`: select when `user_id = auth.uid()` or the owner's profile has `is_private = false`. Insert, update and delete only your own (`user_id = auth.uid()`; `user_id` can't change). `review_likes`: select is visible to all; insert and delete only your own, and only on logs you can see.
- Produces `title_rating_summary(p_title_id bigint) returns table(average numeric, total int, histogram int[])` (`security definer`, `stable`, granted to `anon, authenticated`). Per person, it takes the latest rated `movie` log (by `watched_on desc, created_at desc`), or the `show` log for TV, and counts private users. `histogram` has 10 slots for 0.5…5.0, and `average` is rounded to 2 places. Nothing logged → `(null, 0, '{0,0,0,0,0,0,0,0,0,0}')`.
- Produces `title_reviews(p_title_id bigint, p_limit int default 20, p_offset int default 0) returns table(log_id, user_id, username, display_name, avatar_url, rating, review, contains_spoilers, is_rewatch, watched_on, source, like_count int, liked_by_me boolean)` (`security invoker`, so the RLS above decides visibility). It covers movie and show logs with a review, ordered by `like_count desc, created_at desc`.
- [ ] **Step 1: Write pgTAP tests**
  - `rating_rejects_bad_values`: 0, 0.3, 3.25 and 5.5 each throw `23514`; 0.5 and 5 succeed
  - `log_kind_must_match_title`: a `movie` log on *Harbor Lights* throws `log_kind_mismatch`
  - `one_show_review_per_person`: a second `show` log for the same user and show throws `23505`
  - `movies_can_be_logged_again`: two `movie` logs for the same user and film both insert
  - `rating_summary_counts_each_person_once`: user A logs the film at 2, then later at 4; user B rates it 5 → `total = 2`, `average = 4.50`, with histogram slots for 4.0 and 5.0 equal to 1
  - `private_ratings_count_but_reviews_hidden`: private user C's rating is in the summary total, `title_reviews` run as user A doesn't include C's review, and as C it does
  - `cannot_edit_others_logs`: as A, an update on B's log affects 0 rows
  - `log_revisions_kept_on_edit`: changing a review adds 1 revision row; `authenticated` can't select from `log_revisions`
  - `cannot_like_own_review` and `not_a_review` each throw; liking B's review as A makes `like_count = 1` and `liked_by_me = true`
  - `future_watch_date_rejected`: `watched_on = current_date + 2` throws `23514`
- [ ] **Step 2: Run `pnpm db:test`.** Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run `pnpm db:reset && pnpm db:test && pnpm db:types`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): logs, reviews, likes, community rating summary`

### Task 5: Top 5, Best Episodes, Five Favorites, services, episode check-off, setup flag

**Files:**
- Create: `supabase/migrations/20261128000000_top5_favorites.sql`
- Test: `supabase/tests/top5_favorites.test.sql`

**Interfaces:**
- Produces table `top5_picks(log_id fk logs on delete cascade, rank smallint check 1..5, episode_id fk episodes on delete restrict, note text null ≤ 140, pk (log_id, rank), unique (log_id, episode_id))`. RLS select follows the parent log's visibility. There are no direct writes; changes go only through the RPC below.
- Produces `save_top5(p_title_id bigint, p_picks jsonb) returns void` (`security definer`, granted to `authenticated`). `p_picks` is `[{ "episode_id": 1, "note": "…" }, …]` in rank order, 0–5 items. It needs the caller's `show` log for that title (error `top5_needs_review`), checks that every episode belongs to that show (error `top5_wrong_show`) with no repeats (`top5_duplicate`) and at most 5 picks (`top5_too_many`), then replaces the caller's picks atomically. An empty array clears them.
- Produces `best_episodes(p_title_id bigint, p_limit int default 10) returns table(episode_id, season_number, episode_number, name, still_path, points int, share numeric, lists_total int)` (`security definer`, granted to `anon, authenticated`). Points are `6 - rank`, summed. `share` is the percent of this show's Top 5 lists that include the episode, rounded to a whole number. Order is points desc, then share desc, then season/episode asc. It counts everyone's *current* picks, including private users (anonymous). Episodes with `removed_at` still count.
- Produces table `favorites(user_id fk profiles cascade, media_type text check in ('movie','tv'), position smallint 1..5, title_id fk titles, pk (user_id, media_type, position), unique (user_id, title_id))` with public select (except private owners, same rule as logs) and `save_favorites(p_media_type text, p_title_ids bigint[]) returns void` (max 5, each title's media_type must match: `favorites_wrong_type`, `favorites_too_many`).
- Produces table `user_streaming_services(user_id fk profiles cascade, provider_id fk streaming_providers, pk both)`, readable and writable only by the owner, plus `set_streaming_services(p_provider_ids int[]) returns void` (replaces the set).
- Produces table `episode_watches(user_id fk cascade, episode_id fk episodes restrict, watched_on date default current_date, pk (user_id, episode_id))`, which only the owner can read and write. It never touches the diary or ratings.
- Adds `profiles.onboarded_at timestamptz null` and `complete_onboarding() returns void` (sets it to `now()` if null). The column isn't in the `update` grant.
- [ ] **Step 1: Write pgTAP tests**
  - `top5_needs_review`: `save_top5` without a show log throws `top5_needs_review`
  - `top5_rejects_other_show_episode`, `top5_rejects_duplicates`, `top5_rejects_six`: each throws its code
  - `top5_replaces_atomically`: saving [E1, E2, E3] then [E3, E1] leaves exactly 2 rows, ranked E3 = 1 and E1 = 2
  - `best_episodes_scores_and_shares`: A picks [E1, E2], B picks [E2] → E2 first with 9 points (4 + 5) and share 100, E1 second with 5 points and share 50, `lists_total = 2`
  - `best_episodes_counts_private_users`: private C's picks change the points
  - `deleting_review_clears_top5`: deleting A's show log removes A's picks from `best_episodes`
  - `favorites_type_and_limit`: a TV title in movie favorites → `favorites_wrong_type`; 6 ids → `favorites_too_many`
  - `services_private`: as B, A's services aren't selectable
  - `episode_watches_private`: as B, A's episode watches aren't selectable
  - `complete_onboarding_sets_once`: calling it twice keeps the first timestamp
- [ ] **Step 2: Run `pnpm db:test`.** Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run `pnpm db:reset && pnpm db:test && pnpm db:types`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): Top 5 episodes, Best Episodes, Five Favorites, services, episode check-off`

### Task 6: Edge Functions `catalog` and `catalog-refresh`, deploys, nightly schedule

**Files:**
- Create: `supabase/functions/catalog/index.ts`, `supabase/functions/catalog/handler.ts`, `supabase/functions/catalog-refresh/index.ts`, `supabase/functions/catalog-refresh/handler.ts`, `supabase/functions/deno.json` (import map: `@screenbuff/catalog` → `../../packages/catalog/src/index.ts`, plus `@supabase/supabase-js` via `npm:`)
- Modify: `supabase/config.toml` (`[functions.catalog-refresh] verify_jwt = false`), `.gitignore` (`supabase/functions/.env`), `.github/workflows/deploy-db.yml` (after `db push`: `supabase functions deploy catalog catalog-refresh --project-ref sxgpbmbfyqaerxruxsej`)
- Create: `.github/workflows/catalog-refresh.yml` (cron `0 10 * * *` plus a manual button; it POSTs to `https://sxgpbmbfyqaerxruxsej.supabase.co/functions/v1/catalog-refresh` with header `x-cron-secret: ${{ secrets.CATALOG_CRON_SECRET }}` and fails the run on a non-2xx response)
- Test: `packages/catalog/src/handlers.test.ts` (imports both handlers with fakes), `packages/db/src/catalog.integration.test.ts` (against local `supabase start`, which serves functions)

**First step is a spike:** confirm that `supabase functions serve` (and the deploy bundler) can follow the import map into `packages/catalog`. If it can't, the fallback is a tiny `pnpm build:functions` script that copies `packages/catalog/src` into `supabase/functions/_shared/catalog/` (git-ignored) before serve and deploy. Note which one was used in `docs/runbook.md`.

**Interfaces:**
- Consumes: `createTmdb`, the mappers and `planSeasonRequests` (Task 3); `catalog_upsert`, `catalog_upsert_stubs`, `catalog_replace_list` and `search_catalog` (Task 2).
- `handler.ts` files export pure functions that take their dependencies as arguments, so they can be tested without Deno: `handleCatalog(req: CatalogRequest, deps: { tmdb: Tmdb | null; db: CatalogDb; now: () => Date }): Promise<CatalogResponse>` and `handleRefresh(deps): Promise<{ lists: number; providers: number }>`. `tmdb` is `null` when `TMDB_READ_ACCESS_TOKEN` isn't set (CI, e2e), and then everything works from local data only.
- `catalog` takes `POST` JSON, with the caller's Supabase JWT required (default `verify_jwt`):
  - `{ action: "search", q: string }` → `{ results: SearchResult[] }`. It runs `search_catalog(q, 20)` first. If fewer than 8 local results score ≥ 0.4 and TMDB is available, it calls `searchMulti`, upserts the stubs, then merges them: local results first by score, then TMDB's order, with no duplicates by `(kind, media_type, tmdb_id)`, capped at 20. `SearchResult = { kind: "title" | "person"; media_type?: "movie" | "tv"; tmdb_id: number; name: string; year: number | null; image_path: string | null }`. A `q` that is blank or longer than 100 characters → `{ results: [] }`.
  - `{ action: "ensure_title", media_type: "movie" | "tv", tmdb_id: number }` → `{ status: "ok", title_id: number } | { status: "not_found" } | { status: "unavailable" }`. If `details_synced_at` is within 7 days, it returns immediately without calling TMDB. Otherwise it fetches, maps and calls `catalog_upsert`. If TMDB fails and we have the row (even a stale one) → `ok`. If TMDB fails and we have nothing → `unavailable`. TMDB 404 → `not_found`.
  - `{ action: "ensure_person", tmdb_id: number }` → the same shape with `person_id`, upserting the person, stubs for their filmography, and their credits.
  - Invalid input (unknown action, a non-positive or non-integer id) → HTTP 400 `{ error: "bad_request" }`.
- `catalog-refresh` takes `POST` only, with `x-cron-secret` compared in constant time to the `CATALOG_CRON_SECRET` secret (otherwise 401). It loads `trending/all/week`, `movie/now_playing`, `movie/upcoming`, `tv/on_the_air`, `movie/popular` and `tv/popular` (pages 1–3 each, `region=US`), upserts stubs, and replaces each `catalog_lists` key in order. It refreshes `streaming_providers` from `watch/providers/movie` + `watch/providers/tv` (US), with at most 4 TMDB requests at a time.
- [ ] **Step 1: Do the import-map spike** (above), then write failing tests in `handlers.test.ts` with a fake `Tmdb` and a fake `CatalogDb`:
  - `ensure_title_uses_fresh_cache`: synced 2 days ago → TMDB isn't called
  - `ensure_title_serves_cache_when_tmdb_fails`: stale row plus TMDB throwing 500 → `{ status: "ok" }`
  - `ensure_title_unknown_when_tmdb_fails`: no row plus TMDB throwing 500 → `{ status: "unavailable" }`
  - `ensure_title_not_found`: TMDB 404 → `{ status: "not_found" }`
  - `ensure_long_show_gets_every_season`: the 36-season fixture → `show()` asks for 2 season batches, and the bundle has every season
  - `search_merges_without_duplicates`: 2 local results plus 5 TMDB results, one of them a duplicate → 6 results, local first
  - `search_local_only_without_token`: `tmdb: null` → no error, local results only
  - `refresh_rejects_bad_secret`: → 401
  - `bad_request_on_negative_id`: → 400
  - Integration (local stack, no token): invoking `search` for `"harbor"` returns *Harbor Lights*; `ensure_title` for the seeded film returns `ok` with its id
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the handlers, the thin `index.ts` wrappers (read env, build the service-role client from `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`, which Supabase injects), and the workflows.
- [ ] **Step 4: Run the tests plus `pnpm db:reset`, then the integration test.** Expected: PASS. Then run once locally *with* the token: `ensure_title` for movie 693134 and TV 1396 (both real) returns `ok`, and `search` for `"brekaing bad"` returns Breaking Bad first. That last check is manual; it isn't in CI.
- [ ] **Step 5: Commit** `feat(catalog): edge functions for search and on-demand TMDB sync, nightly refresh`

### Task 7: Shared data layer and the setup gate

**Files:**
- Create: `packages/db/src/{catalog.ts,logs.ts,top5.ts,favorites.ts,onboarding.ts,rating.ts}`
- Modify: `packages/db/src/gate.ts`, `packages/db/src/index.ts`, `packages/db/package.json` (dependency `@screenbuff/catalog`; the integration script runs every `*.integration.test.ts`)
- Test: `packages/db/src/{rating,top5,gate}.test.ts`, `packages/db/src/logging.integration.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 4, 5 and 6 (function names and payloads above).
- Produces (each takes `client: ScreenbuffClient` first):
  - Catalog: `searchCatalog(client, q): Promise<SearchResult[]>`, `ensureTitle(client, media_type, tmdbId): Promise<EnsureResult>`, `ensurePerson(client, tmdbId)`, `getTitle(client, media_type, tmdbId): Promise<TitleDetail | null>` (title with genres, cast/crew joined to people, and seasons with episodes for TV), `getPerson(client, tmdbId): Promise<PersonDetail | null>` (credits grouped Acting / Directing / Writing / other, newest first), `getCatalogList(client, key, limit = 20)`, `getRatingSummary(client, titleId)`, `getTitleReviews(client, titleId, page)`, `getBestEpisodes(client, titleId)`, `listStreamingProviders(client)`
  - Logging: `type LogInput = { titleId: number; kind: "movie" | "show" | "season"; seasonId?: number; watchedOn: string; rating: number; review: string | null; containsSpoilers: boolean; isRewatch: boolean; liked: boolean; watchedThroughSeason?: number | null }`. Also `saveLog(client, input, existingLogId?): Promise<Log>`, `deleteLog(client, logId)`, `getMyLogsForTitle(client, titleId): Promise<Log[]>`, `getDiary(client, userId, { before?: string; limit?: number }): Promise<DiaryEntry[]>` (each entry is a log joined to its title, newest `watched_on` first), `likeReview(client, logId)` and `unlikeReview(client, logId)`
  - Top 5: `saveTop5(client, titleId, picks: { episodeId: number; note: string | null }[])`, `getTop5(client, logId)`, and `validateTop5(picks): { ok: true } | { ok: false; reason: "too_many" | "duplicate" | "note_too_long" }` (the same rules as the database, for instant feedback). `Top5Error { reason: "needs_review" | "wrong_show" | "duplicate" | "too_many" }` is mapped from the error codes.
  - Favorites, services and setup: `saveFavorites(client, media_type, titleIds)`, `getFavorites(client, userId): Promise<{ movie: TitleCard[]; tv: TitleCard[] }>`, `setStreamingServices(client, ids)`, `getMyStreamingServices(client)`, `completeOnboarding(client)`, `toggleEpisodeWatched(client, episodeId, watched: boolean)`, `getMyEpisodeWatches(client, titleId): Promise<Set<number>>`
  - Ratings: `RATING_STEPS = [0.5, 1, …, 5]`, `clampRating(n: number): number` (rounds to the nearest half and clamps to 0.5–5), and `formatRating(n): string` → `"4.5"`
  - Gate: `GateState` gains `hasOnboarded: boolean`. New rule: signed in, with a username, and not onboarded, on any path outside `/welcome/*` and `/auth/*` → `/welcome/favorites`. Everything else stays the same. The signed-out protected list is unchanged; `/movie`, `/tv`, `/person`, `/search` and `/u` stay public.
- [ ] **Step 1: Write failing tests**
  - unit: `clampRating(3.3)` → 3.5; `clampRating(0)` → 0.5; `clampRating(9)` → 5; `formatRating(4)` → `"4.0"`
  - unit: `validateTop5` with 6 picks → `too_many`; a repeated episode → `duplicate`; a 141-character note → `note_too_long`
  - unit gate: `sends-unonboarded-to-setup`: `{signedIn: true, hasUsername: true, hasOnboarded: false}` on `/home` → `/welcome/favorites`; on `/welcome/services` → `null`; onboarded on `/` → `/home`; signed out on `/movie/1-x` → `null`; every existing case still passes
  - integration: seeded alice logs *Harbor Lights* at 4.5 → `saveTop5` with two episodes → `getBestEpisodes` lists them; bob calling `saveTop5` with no review rejects with `reason: "needs_review"`; `getDiary(alice)` returns the log with its title name
- [ ] **Step 2: Run `pnpm --filter @screenbuff/db test` and `test:integration`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Update the web proxy and the mobile layout so they pass `hasOnboarded` (from `profiles.onboarded_at`).
- [ ] **Step 4: Run the unit, integration and existing e2e suites.** The existing e2e sign-up tests now land on `/welcome/favorites` after the username, so update them to press "Skip for now" twice. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): shared catalog, logging and Top 5 helpers; setup gate`

### Task 8: UI components, part 1: titles and ratings

**Source of truth:** for each component, read `docs/design/system/components/<group>/<Name>.{prompt.md,jsx,d.ts}` and match its props and look, built with Tamagui like piece 1's components. Each one has an accessible label.

**Files:**
- Create in `packages/ui/src/components/`: `Poster.tsx`, `Badge.tsx`, `RatingDisplay.tsx`, `RatingInput.tsx`, `RatingHistogram.tsx`, `ReviewCard.tsx`, `Tabs.tsx`, `Sheet.tsx` (bottom sheet on native, centred dialog on web, per the web kit), `TextArea.tsx`, `Switch.tsx`, `Chip.tsx`, `EmptyState.tsx`, `Skeleton.tsx`, `IconButton.tsx`, `Icon.tsx`
- Modify: `packages/ui/src/index.ts`
- Test: `packages/ui/src/media.test.tsx`

**Interfaces:**
- Produces (props as in each `.d.ts`, with these fixed):
  - `Poster`: `{ title: string; kind: "film" | "tv"; imageUrl?: string | null; size?: "sm" | "md" | "lg"; tilt?: number; onPress?: () => void }`. Without an image it draws the typographic placeholder. Only `lg` tilts. Its label is `"{title}, {Film|TV} poster"`.
  - `RatingDisplay`: `{ value: number | null; showValue?: boolean; count?: string; size?: number }`. Its label is `"Rated 4.5 out of 5"`, or `"Not rated yet"` when there's no value.
  - `RatingInput`: `{ value: number | null; onChange: (v: number) => void }`. Tap or drag picks the half star (uses `clampRating`). Arrow keys step by 0.5. The accessibility role is `adjustable` with `increment`/`decrement` actions, and the label is `"Your rating"` with value text `"4.5 stars"`.
  - `RatingHistogram`: `{ counts: number[] }` (10 slots; the tallest is `rating` colored); its label is `"Ratings: most common is 4 stars"`.
  - `ReviewCard`: `{ author; avatarUrl?; date; rating; text; spoiler?; imported?; likes; liked?; onLike?; onReport?; sticker? }`. When `spoiler` is set, the text is replaced by a cover button "Contains spoilers. Tap to show." until it's pressed (the design uses a labelled cover, not blur alone).
- [ ] **Step 1: Write failing tests** (React Testing Library through the existing UI test setup):
  - `RatingInput` arrow-right from 3 calls `onChange(3.5)`; at 5 it stays at 5; arrow-left at 0.5 stays at 0.5
  - `RatingDisplay` null → label `"Not rated yet"`
  - `ReviewCard` with `spoiler` hides the text until the cover is pressed, then shows it
  - `Poster` with no image renders the title text and the label `"Harbor Lights, TV poster"`
  - `RatingHistogram` marks slot 8 (4.0) as most common for `[0,0,0,1,2,3,5,9,4,1]`
- [ ] **Step 2: Run `pnpm --filter @screenbuff/ui test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Icons come from the set the design system names in `components/core/Icon.prompt.md`.
- [ ] **Step 4: Run tests and `pnpm typecheck`.** Expected: PASS. The contrast tests still pass.
- [ ] **Step 5: Commit** `feat(ui): posters, ratings, review cards and sheets from the design system`

### Task 9: UI components, part 2: Top 5, Best Episodes, diary, rows

**Files:**
- Create in `packages/ui/src/components/`: `Top5List.tsx`, `Top5Editor.tsx`, `BestEpisodesList.tsx`, `DiaryRow.tsx`, `PosterRow.tsx` (a horizontal scroll of `Poster`s with a section heading), `SearchField.tsx`, `TmdbAttribution.tsx`, `CoachMark.tsx`
- Test: `packages/ui/src/top5.test.tsx`

**Interfaces:**
- Produces:
  - `Top5List`: `{ show: string; episodes: { title: string; code: string; note?: string | null }[] }`. `code` is formatted by the exported `episodeCode(season, episode)` → `"S2 E7"`.
  - `Top5Editor`: `{ episodes: { id: number; title: string; code: string; note: string | null }[]; onChange(next): void; onAdd(): void }`. It has five slots, with dashed empty ones. Up and down buttons are labelled `"Move {title} up"`/`"down"`, there's a remove button, and a note field with a 140-character counter.
  - `BestEpisodesList`: `{ show: string; total: number; episodes: { title: string; code: string; share: number }[] }`. With 0 lists it shows the empty copy "No Top 5s yet. Be the first to pick." `total` is formatted with thousands separators.
  - `DiaryRow`: `{ day: string; weekday: string; title: string; kind: "film" | "tv"; rating: number | null; rewatch?: boolean; review?: boolean; onPress? }`
  - `TmdbAttribution`: the TMDB logo (official SVG, stored at `packages/ui/assets/tmdb.svg`) plus the exact text from Global Constraints
- [ ] **Step 1: Write failing tests**
  - `Top5Editor` "Move Low Tide up" on slot 2 calls `onChange` with the two items swapped; slot 1 has no "up" button
  - `Top5Editor` shows 3 dashed empty slots when given 2 episodes
  - `BestEpisodesList` with `total: 0` shows the empty copy; `total: 8214` shows `"8,214"`
  - `episodeCode(2, 7)` → `"S2 E7"`
  - `TmdbAttribution` renders the exact attribution text
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): Top 5 editor and list, Best Episodes, diary rows, attribution`

### Task 10: Web: Home, search, movie, show and person pages

**Files:**
- Create: `apps/web/app/search/page.tsx` + `SearchView.tsx`, `apps/web/app/movie/[id]/page.tsx`, `apps/web/app/tv/[id]/page.tsx`, `apps/web/app/components/TitlePage.tsx` (shared by both), `apps/web/app/person/[id]/page.tsx`, `apps/web/app/components/SiteFooter.tsx` (attribution), `apps/web/app/components/TopNav.tsx` (search field, Home, Profile)
- Modify: `apps/web/app/home/page.tsx` + `HomeView.tsx`, `apps/web/app/layout.tsx`, `apps/web/next.config.ts` (`images.remotePatterns` for `image.tmdb.org`)
- Test: `apps/web/e2e/catalog.spec.ts`

**Interfaces:**
- Consumes: Task 7 catalog helpers; Tasks 8–9 components; `titlePath`, `parseTitleParam`, `imageUrl` (Task 3).
- Behavior:
  - Title pages are server-rendered. They read the title from the database; if it's missing or a stub, they call `ensureTitle` and read again. `not_found` → Next's `notFound()` with the copy "We couldn't find that one." `unavailable` → "We couldn't load this right now. Try again in a minute." If the slug in the URL doesn't match → a permanent redirect to `titlePath`. `generateMetadata` gives the title `"{name} ({year}) · {APP_NAME}"`.
  - Layout follows the web UI kit's title page: hero poster, badge, name, year · runtime · certification, community `RatingDisplay` with count, `RatingHistogram`, a "Log it" button (or "You rated it 4.5") and a trailer link. For TV, `BestEpisodesList` sits above the tabs. Tabs: Reviews / Cast (/ Episodes for TV; Details for film). Reviews come from `getTitleReviews` with "Show more" paging.
  - The person page shows the photo, name, department, and filmography grouped by role. When signed in, it shows "You've seen X of Y" and a "Hide what I've seen" toggle. It calls `ensurePerson` the same way.
  - Search runs at `/search?q=`, typing debounced 250ms, with results grouped as Movies & shows and People. No results → "Nothing yet. Try a different spelling?" The query only lives in the URL; it's never sent to analytics.
  - Home: "Trending this week", "New in theaters" (`now_playing`), "New episodes" (`on_the_air`) and "Coming soon" (`upcoming`) as `PosterRow`s, plus "Your recent logs" (the latest 5 diary entries) when signed in. Sign out and Settings move to the TopNav menu.
  - Analytics: `title_viewed { media_type }` on a title page's mount; `title_searched { results }` once per settled query.
- [ ] **Step 1: Write failing e2e tests** (local stack, seed fixtures, no TMDB token):
  - `search-finds-show`: type "harbr" → *Harbor Lights* appears → click → URL is `/tv/900000002-harbor-lights`
  - `search-accents`: "amelie" → *Amélie Rêve*
  - `wrong-slug-redirects`: `/movie/900000001-oops` → `/movie/900000001-the-long-intermission`
  - `unknown-title-404`: `/movie/999999999-nope` shows "We couldn't find that one." With no token, `ensure_title` returns `unavailable`, so the test checks for either copy.
  - `title-page-signed-out`: a signed-out visitor sees the film's name, community rating and a "Log it" button that leads to `/sign-in`
  - `person-page`: `/person/900000010-dana-okafor` lists both seeded films
  - `attribution-visible`: the footer contains the TMDB attribution text
- [ ] **Step 2: Run `pnpm --filter web e2e`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run e2e plus `pnpm --filter web test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): home rows, search, movie, show and person pages`

### Task 11: Web: logging, Top 5, likes, episodes, setup, profile and diary

**Files:**
- Create: `apps/web/app/components/LogDialog.tsx`, `apps/web/app/components/Top5Dialog.tsx` (with an episode picker: season tabs, then the episode list), `apps/web/app/components/EpisodesTab.tsx`, `apps/web/app/welcome/favorites/page.tsx`, `apps/web/app/welcome/services/page.tsx`, `apps/web/app/u/[username]/page.tsx` (tabs: Profile with Five Favorites and recent reviews, Diary)
- Modify: `TitlePage.tsx`, `apps/web/app/welcome/username/UsernameForm.tsx` (go to `/welcome/favorites` next)
- Test: `apps/web/e2e/logging.spec.ts`, `apps/web/e2e/onboarding.spec.ts`

**Interfaces:**
- Consumes: Task 7 logging, Top 5, favorites, setup and episode helpers.
- Behavior (copy is exact):
  - `LogDialog` (title "What did you think?"): `RatingInput`, a watched-on date (default today, not in the future), "Add a review (optional)", the "Contains spoilers" switch once there's text, "I've seen this before" (rewatch; on by default if you've logged this movie before), the like heart, and Save (disabled until there's a rating). For a show it also has "Watched through season" (1…number of seasons, or blank). Editing your show review opens it prefilled. A movie you've logged before offers "Edit last log" or "Log again".
  - After saving a show review the first time, the `CoachMark` "Pick your Top 5" appears: "You just rated a show. Rank your five favorite episodes and see how fans voted."
  - `Top5Dialog` uses `Top5Editor` + `validateTop5`. "Save Top 5" calls `saveTop5`, then Best Episodes refreshes.
  - The Episodes tab lists seasons and episodes with a check toggle each, and "Mark season watched" per season, all signed-in only. It never changes the diary. Each season also has "Review this season", which opens `LogDialog` with `kind: "season"` (optional, never prompted).
  - Like button on others' reviews; your own reviews have none.
  - Setup: `/welcome/favorites` ("Pick a few favorites", search-and-tap, up to 5 movies and 5 shows; "Next", or "Skip for now") → `/welcome/services` ("Which services do you have?", provider chips; "Done", or "Skip for now") → `completeOnboarding` → `/home`.
  - `/u/[username]`: Five Favorites (movies row, shows row; your own profile has an "Edit" link), recent reviews, and a Diary tab grouped under month headers with `DiaryRow`s. A private profile viewed by someone else shows "This account is private."
  - Analytics: `title_logged { media_type, rated, reviewed, rewatch, spoiler }`, `top5_saved { count }`, `review_liked`, `favorites_picked { count }`, `services_picked { count }`, `onboarding_completed { skipped_import: true }`.
- [ ] **Step 1: Write failing e2e tests**
  - `log-movie-rating-only`: sign in as a new user, skip setup, open the film, rate 4.5, Save → the button reads "You rated it 4.5", and the community count goes up by 1
  - `log-review-with-spoiler`: save a review with spoilers on → as a second user, the review shows "Contains spoilers. Tap to show." and the text appears after tapping
  - `show-review-then-top5`: rate *Harbor Lights* → the coach mark appears → pick 2 episodes, reorder them, Save → Best Episodes lists both, and your Top 5 shows them in the new order
  - `edit-show-review`: change the rating to 3 → the title has one review from you, not two
  - `like-review`: user B likes user A's review → the count reads 1; A's own review has no like button
  - `diary-lists-logs`: after two logs, `/u/<name>?tab=diary` shows both under the current month
  - `onboarding-flow`: a new user → username → pick 1 movie → Next → pick `Lantern+` → Done → Home; the profile shows that favorite
  - `onboarding-skip`: Skip for now twice → Home, and reopening `/home` doesn't send them back to setup
- [ ] **Step 2: Run e2e.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all web tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): logging, Top 5, likes, episode check-off, setup, profile and diary`

### Task 12: Mobile: Home, search, title and person screens

**Files:**
- Create: `apps/mobile/app/(tabs)/_layout.tsx` (tab bar: Home, Search, Profile, per `ui_kits/mobile/Shell.jsx`), move `home.tsx` into `(tabs)/home.tsx`, `(tabs)/search.tsx`, `(tabs)/profile.tsx` (placeholder until Task 13), `app/movie/[id].tsx`, `app/tv/[id].tsx`, `app/person/[id].tsx`, `components/TitleScreen.tsx`
- Modify: `apps/mobile/app/_layout.tsx` (gate paths), `apps/mobile/app/settings/account.tsx` (add an "About" section with `TmdbAttribution`)
- Test: `apps/mobile/.maestro/search_and_title.yaml`, `apps/mobile/.maestro/person.yaml`

**Interfaces:**
- Consumes: the same helpers and components as Task 10. Same behavior, copy and analytics as the web pages, laid out per `ui_kits/mobile/TitleScreen.jsx` and `OtherScreens.jsx` (search). The route params use the same `{tmdbId}-{slug}` format, so links from the web open the same screen (deep link scheme `screenbuff://movie/...`). A wrong slug just loads; there's no redirect on mobile.
- [ ] **Step 1: Write failing Maestro flows:** `search_and_title.yaml` (search "harbr" → tap *Harbor Lights* → sees "Best Episodes" and "Log it"); `person.yaml` (open the film → Cast → Dana Okafor → sees both films)
- [ ] **Step 2: Run `maestro test .maestro/search_and_title.yaml`.** Expected: FAIL. (As in piece 1, these may run only in CI's `mobile-e2e`.)
- [ ] **Step 3: Implement.** Existing Maestro flows that reached Home now pass through setup: update `common/sign_in.yaml` to tap "Skip for now" twice when it's shown.
- [ ] **Step 4: Run `pnpm --filter mobile test`, `pnpm typecheck` and the Maestro flows.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(mobile): tabs, home rows, search, title and person screens`

### Task 13: Mobile: logging, Top 5, likes, episodes, setup, profile and diary

**Files:**
- Create: `apps/mobile/components/{LogSheet,Top5Screen,EpisodesTab}.tsx`, `apps/mobile/app/top5/[titleId].tsx`, `apps/mobile/app/welcome/favorites.tsx`, `apps/mobile/app/welcome/services.tsx`, `apps/mobile/app/u/[username].tsx`, and fill in `(tabs)/profile.tsx` (your own profile, linking to the Diary)
- Test: `apps/mobile/.maestro/{log_and_top5,onboarding_setup}.yaml`

**Interfaces:**
- Consumes: the same as Task 11. Same behavior, copy and analytics, laid out per `ui_kits/mobile/LogSheet.jsx`, `Top5Screen.jsx`, `Onboarding.jsx` and `ProfileTabs.jsx`. `Top5Editor` adds drag-to-reorder on native, and its up/down buttons stay.
- [ ] **Step 1: Write failing Maestro flows:** `log_and_top5.yaml` (rate *Harbor Lights* → Save → the coach mark → pick 2 episodes → Save → sees them under "Your Top 5"); `onboarding_setup.yaml` (a new user → username → pick a favorite → Next → pick a service → Done → Home)
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all mobile tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(mobile): logging, Top 5, likes, episode check-off, setup, profile and diary`

### Task 14: Go live and document

**Files:**
- Modify: `docs/runbook.md` (new sections: "The movie and TV catalog", "If the nightly refresh fails", "Edge Functions"), `docs/analytics/tracking-plan.md` (mark First-time setup and Finding and logging as live), `C:\Users\Tyler\.claude\projects\G--Marquee\memory\foundation-status.md`

**Interfaces:** none.

- [ ] **Step 1: Set production secrets** (Claude runs these; Tyler doesn't need to copy anything): `pnpm exec supabase secrets set --project-ref sxgpbmbfyqaerxruxsej TMDB_READ_ACCESS_TOKEN=… CATALOG_CRON_SECRET=<new random 32 bytes>`, piping from the local files so nothing is printed, and set the same `CATALOG_CRON_SECRET` as a GitHub repo secret with `gh secret set`.
- [ ] **Step 2: Merge**, then check that `deploy-db` is green (migrations pushed, functions deployed). Run `catalog-refresh` once by hand (`gh workflow run catalog-refresh.yml`): it's green, and `select list_key, count(*) from catalog_lists group by 1` on prod shows 6 lists.
- [ ] **Step 3: Live check on https://screenbuff.vercel.app** (after Tyler clicks Redeploy if needed): search "brekaing bad" → open it → rate it → pick a Top 5 → it shows in Best Episodes. Delete that test log afterwards.
- [ ] **Step 4: Write the runbook sections** in plain English: where the catalog comes from, what the nightly job does, how to rerun it, and what "TMDB unavailable" means for users.
- [ ] **Step 5: Commit** `docs: catalog runbook, tracking plan live for piece 2`

---

## How this ships

Three pull requests, so each one is small enough to review and safe to deploy on its own:
1. **Backend** (Tasks 1–7): database, TMDB functions, shared helpers. Nothing visible changes except that existing users get the setup steps after their username.
2. **Web** (Tasks 8–11).
3. **Mobile + go-live** (Tasks 12–14).

## Done means

- On the website and the phone, Tyler can search "brekaing bad", open the show, rate it in his own words, pick a Top 5, and see the community score and fan-ranked Best Episodes.
- Every TMDB movie, show and person is reachable, and new or trending titles appear by themselves each day.
- Private accounts' ratings count, but their reviews stay hidden.
- The TMDB key is only on Supabase, and the TMDB credit is visible.
