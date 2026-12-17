# Where to watch (piece 8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Where to watch" section on every movie and TV page, a Settings link to change streaming services, and an "On my services" filter on your own watchlist, on the website and the phone.

**Architecture:** Where-to-watch rows already live in `title_availability` (piece 6). This piece also fills them whenever a title's details are fetched (one more `append_to_response` part on the same TMDB request) and adds watchlist titles to the nightly refresh. Two read functions in SQL serve the screens: `where_to_watch(title)` and `get_watchlist_on_my_services(...)`. Grouping and wording live in `packages/db`; one display component in `packages/ui`.

**Tech Stack:** Supabase Postgres + pgTAP, Deno Edge Functions via `packages/catalog` (vitest), `packages/db` (vitest), Tamagui `packages/ui`, Next.js 16 web (Playwright), Expo Router phone (Maestro).

**Spec:** `docs/superpowers/specs/2026-12-16-where-to-watch-design.md`

## Global Constraints

- New migration: `supabase/migrations/20261217000000_where_to_watch.sql`. Backward-compatible (new functions plus a `create or replace` of `recs_extras_todo` that keeps its signature and existing behavior).
- US only: every read and write uses `country_code = 'US'`.
- Exact copy:
  - Section heading `Where to watch`.
  - Your own services, one line each: `On {Service} · one of your services`.
  - Other streaming: `Streaming on {A}, {B}` (all other `stream` providers, by `display_priority`, one line).
  - Rent or buy: `Rent or buy on {A}, {B}` (rent and buy providers merged, de-duplicated by name, by `display_priority`, one line).
  - Nothing at all: `Not streaming right now.`
  - Under the section, always: the existing `JustWatchCredit` (`Where to watch: data from JustWatch.`).
  - Settings link: `My streaming services` (web → `/welcome/services`; phone → `/welcome/services`), placed right after `Hidden from picks`.
  - Watchlist toggle (own watchlist only): `On my services`; empty filtered list: `Nothing on your watchlist is streaming on your services right now.`; someone with no services picked who turns it on: `Pick your streaming services to use this filter.` with a link `Pick services` to the services screen.
- Labels only: no links or buttons to streaming services.
- `packages/ui` must not import `packages/db`. CI builds the web app with no settings.
- Analytics: `watchlist_filtered` (no properties) when the toggle turns on; add it to `packages/analytics` and `docs/analytics/tracking-plan.md`.

## Review Focus

1. A title with no availability rows at all (never fetched, or TMDB has nothing) → `Not streaming right now.` on the page, and it never appears under the watchlist filter. (Task 1 `where_to_watch_empty`, Task 3 grouping test.)
2. Signed out, or signed in with no services → no `· one of your services` lines; everything shows under `Streaming on …`. (Task 1 `where_to_watch_signed_out`.)
3. The same provider offered as both rent and buy, or the same service under two provider ids with the same name → appears once in `Rent or buy on …`. (Task 3 `groups dedupe`.)
4. Someone else's watchlist: the filter isn't shown, and `get_watchlist_on_my_services` only ever returns the caller's own rows. (Task 1 `watchlist_filter_own_only`.)
5. TMDB fails on a details fetch → the title page still loads (existing fallback) and existing availability rows are kept, not wiped. (Task 2 `keeps availability when TMDB fails`.)

---

### Task 1: Database

**Files:**
- Create: `supabase/migrations/20261217000000_where_to_watch.sql`, `supabase/tests/where_to_watch.test.sql`
- Regenerate: `packages/db/src/database.types.ts`

**Interfaces (produces):**
- `catalog_set_availability(p_title bigint, p_rows jsonb) returns int` (service role only): replaces that title's US rows with `p_rows` (`[{provider_id, provider_name, kind, display_priority}]`, same shape as `recs_extras_upsert`'s `availability`); an empty array clears them.
- `where_to_watch(p_title bigint) returns table(provider_id int, provider_name text, kind text, display_priority int, mine boolean)` (anon + authenticated, `security definer`, `stable`): the title's US rows; `mine` is true when a signed-in caller has that `provider_id` in `user_streaming_services` and `kind = 'stream'`.
- `get_watchlist_on_my_services(p_limit int default 50, p_before_added_at timestamptz default null, p_before_title bigint default null) returns table(added_at timestamptz, title_id bigint)` (authenticated): the caller's own watchlist rows whose title streams (`kind = 'stream'`, US) on one of the caller's services, newest first, same cursor rule as `getWatchlist` (`added_at < before` or equal with `title_id < before_title`), limit clamped to 1-100.
- `recs_extras_todo`: re-created from its LAST definition in `20261215000000_recommendations.sql`, adding titles on anyone's watchlist to the candidates (after anchors and pool, alongside opened titles). Signature and grants unchanged.

- [ ] **Step 1: Write failing pgTAP tests** `where_to_watch.test.sql`: `where_to_watch_mine` (A has Netflix; Netflix stream row → `mine` true; rent row for Netflix → false); `where_to_watch_signed_out` (anon gets rows, all `mine` false); `where_to_watch_empty` (no rows → 0 rows); `catalog_set_availability_replaces` (second call replaces; `[]` clears; other countries untouched; `authenticated` can't execute); `watchlist_filter_own_only` (A's filter returns A's streamable rows only, never B's; a rent-only title is excluded; cursor paging works; limit clamped); `extras_todo_includes_watchlist` (a stub title only on a watchlist appears in `recs_extras_todo(10)`).
- [ ] **Step 2: Run, watch them fail.** `pnpm exec supabase test db supabase/tests/where_to_watch.test.sql` → FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: `pnpm exec supabase db reset`, rerun (PASS), full suite once, `pnpm db:types`.**
- [ ] **Step 5: Commit** `feat(db): where to watch, watchlist filter on my services`.

### Task 2: Fetch availability with title details (packages/catalog + catalog function)

**Files:** `packages/catalog/src/tmdb.ts`, `map.ts`, `types.ts`, `handlers/db.ts`, `handlers/catalog.ts`, `handlers/fakes.ts`, tests; `supabase/functions/_shared/catalog-db.ts`.

**Interfaces:**
- `CatalogBundle` gains `availability: AvailabilityRow[]` (`{ provider_id, provider_name, kind, display_priority }`, US only; TMDB `flatrate`, `free`, `ads` → `stream`; text cleaned with the same helper `mapExtras` uses). Reuse the extras availability mapping (extract one shared function; don't duplicate it).
- `Tmdb.movie` appends `watch/providers` to `credits,videos,release_dates`; `Tmdb.show` appends it to its first request's `aggregate_credits,content_ratings,videos`.
- `CatalogDb.setAvailability(titleId: number, rows: AvailabilityRow[]): Promise<void>` → rpc `catalog_set_availability(p_title, p_rows)`.
- `ensureTitle`'s store step: `upsertTitle(bundle)`, then if an id came back, `setAvailability(id, bundle.availability)`. Failure of `setAvailability` is logged and does not fail the page (title id still returned).
- [ ] **Step 1: Failing tests:** `movie bundle carries US availability` (fixture with flatrate + rent + buy + another country); `show bundle carries US availability`; `ensureTitle stores availability after the title`; `keeps availability when TMDB fails` (TMDB throws on a stale title → `setAvailability` not called); `availability failure doesn't fail the page`.
- [ ] **Step 2: Watch them fail** (`pnpm --filter @screenbuff/catalog test`).
- [ ] **Step 3: Implement**, including the Deno wrapper method.
- [ ] **Step 4: catalog tests, typecheck, lint; importers tests (they use the Tmdb fake).**
- [ ] **Step 5: Commit** `feat(catalog): fetch where to watch with title details`.

### Task 3: Shared helpers and the display component

**Files:** `packages/db/src/where-to-watch.ts` (+ test, export), `packages/db/src/watchlist.ts` (+ test), `packages/ui/src/components/WhereToWatch.tsx` (+ test, export), `packages/analytics/src/index.ts`, `docs/analytics/tracking-plan.md`.

**Interfaces:**
- `getWhereToWatch(client, titleId): Promise<WhereToWatchRow[]>` (rpc).
- `whereToWatchGroups(rows): { mine: string[]; streaming: string[]; rentOrBuy: string[] }` — names only; `mine` = stream rows with `mine`; `streaming` = other stream rows; `rentOrBuy` = rent + buy, de-duplicated by name; each sorted by `display_priority` then name; a name in `mine` never repeats in `streaming`.
- `getWatchlist(client, userId, { before?, limit?, onMyServices?: boolean })`: when `onMyServices`, calls `get_watchlist_on_my_services` for the page's `(added_at, title_id)` list, then loads those title cards (one `titles` query, `in` ids) and returns them in the RPC's order as `WatchlistCard[]`. `userId` is ignored for the filter (the RPC uses the caller).
- `hasStreamingServices(client): Promise<boolean>` if not already exported (check `onboarding.ts`; reuse what exists).
- `WhereToWatch` (packages/ui) props `{ mine: string[]; streaming: string[]; rentOrBuy: string[] }`: heading `Where to watch`, the lines from Global Constraints, then `<JustWatchCredit />`. Region role with label `Where to watch`.
- [ ] **Step 1: Failing tests:** `groups mine, streaming, rent or buy`; `groups dedupe` (same name rent+buy and two ids same name); `mine never repeats in streaming`; empty → all empty; `getWatchlist onMyServices keeps RPC order`; UI: each line's exact text, `Not streaming right now.` when all empty, credit present.
- [ ] **Step 2: Watch them fail.**
- [ ] **Step 3: Implement; add `watchlist_filtered` event + tracking-plan row.**
- [ ] **Step 4: db, ui, analytics tests; typecheck; lint.**
- [ ] **Step 5: Commit** `feat: where-to-watch helpers and section component`.

### Task 4: Website

**Files:** `apps/web/app/components/titleRoute.tsx` (load `getWhereToWatch`, failure → `[]`), `apps/web/app/components/TitlePage.tsx` (render `WhereToWatch` right above the tabs), `apps/web/app/settings/account/AccountSettings.tsx` (link after `Hidden from picks`), `apps/web/app/u/[username]/WatchlistTab.tsx` (+ page loader if needed: toggle on own watchlist only), `apps/web/e2e/where-to-watch.spec.ts`.

- [ ] **Step 1: Failing e2e** `where-to-watch.spec.ts`: `title_page_where_to_watch` (signed-out `The Quiet Ferry` page shows `Where to watch` and `Streaming on Netflix`; signed-in user who picked Netflix at sign-up sees `On Netflix · one of your services`); `not_streaming` (`Lantern Season` shows `Not streaming right now.`); `settings_link` (`My streaming services` opens the services screen; saving returns home); `watchlist_filter` (user with Netflix watchlists `The Quiet Ferry` and `Lantern Season`; toggle `On my services` shows only The Quiet Ferry; a user with no services sees `Pick your streaming services to use this filter.`). Seed already has Netflix availability for The Quiet Ferry; check how the sign-up services step lets a test pick Netflix (seeded providers) and adjust the seed only if Netflix isn't offered.
- [ ] **Step 2: Watch it fail** (from `apps/web`, `supabase db reset` first, `pnpm exec playwright test where-to-watch --workers=2 --reporter=line`).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: web unit/typecheck/lint; e2e `where-to-watch catalog recs profile-edit --workers=2`.**
- [ ] **Step 5: Commit** `feat(web): where to watch, services in Settings, watchlist filter`.

### Task 5: Phone

**Files:** `apps/mobile/components/TitleScreen.tsx` (load + render above the tabs), `apps/mobile/app/settings/account.tsx` (button after `Hidden from picks`), `apps/mobile/components/profile/WatchlistTab.tsx` (toggle, own only), `apps/mobile/.maestro/where_to_watch.yaml`.

- [ ] **Step 1: Maestro flow** `where_to_watch.yaml`: new user, skip setup; `openLink screenbuff://movie/{tmdb id of The Quiet Ferry}-the-quiet-ferry` (check the seed's tmdb id and the phone's movie route format), wait for `Where to watch` and `Streaming on Netflix`; then use `common/open_account_settings.yaml`, tap `My streaming services`, assert the services screen title. Mind that Home has the picks row (scroll rather than assume visibility).
- [ ] **Step 2: Implement.**
- [ ] **Step 3: `pnpm --filter mobile typecheck|lint|test`.**
- [ ] **Step 4: Commit** `feat(mobile): where to watch, services in Settings, watchlist filter`.

### Task 6: Docs

- [ ] Runbook: a short "Where to watch (piece 8)" section (where the data comes from, JustWatch credit rule, refresh: on page open + nightly for pool/watchlist/opened titles; showtimes and deep links deliberately not at launch, with the reasons and costs). Launch checklist: where-to-watch lines match reality for a few titles; services change in Settings; watchlist filter. Main spec: mark showtimes/ticket links as post-launch (feature board) and where-to-stream as labels. CLAUDE.md status: piece 8 built, pending merge. Fold `reports/Piece 8 data pricing 2026.md` findings into the private pricing notes (`G:\Screenbuff-private\business\data-pricing-research.md`, outside the repo) as an "Update 2026-12-14" section (costs table, decisions), then delete the untracked `reports/` and `research_notes/` folders.
- [ ] Commit `docs: where to watch (piece 8), pricing update`.
