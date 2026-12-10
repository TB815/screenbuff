# Import & Export Implementation Plan (Piece 4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Someone coming from Letterboxd, IMDb or Trakt can bring their history with them (diary, ratings, reviews, likes, watchlist, lists, favorites) by choosing their export file, on the website or the phone. Anyone can download everything they've put into Screenbuff as a .zip at any time.

**Architecture:** The file is read on the person's own device. A shared parser (`@screenbuff/importers`) turns each service's export into one list of plain "import items" and sends them to the database in one call, which creates an import job. A new Edge Function, `import`, works through the job in the background. It matches each item to a TMDB title (the local catalog first, then a shared match cache, then TMDB itself), adds missing titles to the catalog, and writes logs, watchlist entries, lists and favorites marked as imported. Items it can't match wait for the person to pick the right title or skip them. Export is one SQL function returning everything the person owns, which the shared code turns into CSV and JSON files in a .zip.

**Tech Stack:** Same as pieces 2–3. New pure-JS libraries that run in the browser, on phones and in Deno: `fflate` (zip) and `papaparse` (CSV). New Expo modules: `expo-document-picker` (choose a file) and `expo-sharing` (save or share the export). Both are in Expo Go.

**Spec:** `docs/superpowers/specs/2026-11-10-marquee-design.md`: §2 (switching costs nothing; never lock people in), §4 Switching & accounts, §4 First-time experience (optional import at signup), §5 (imports run as background jobs), §6.2 (imports seed recommendations), §11 (imported history is added quietly and marked "imported").

**Built on pieces 2–3:** `docs/superpowers/plans/2026-11-25-logging-core.md` and `docs/superpowers/plans/2026-11-26-lists-and-social.md`. Their Global Constraints still apply. The feed already skips imported logs (`logs.source = 'import'`).

**Not in this piece (on purpose):**
- **Serializd.** It has no data export we can rely on (no published file format). The source picker shows it as "Coming soon". Ruling: add it as a fifth parser once someone sends a real Serializd export file. It's one new parser module and nothing else changes.
- **Screening imported reviews** (spec §11's low-priority moderation pass) belongs to piece 5. Imported reviews are already findable by `source = 'import'`.
- **Recommendations from imports** (piece 6) read the same logs, so nothing extra is needed here.
- **Connecting a Trakt account by sign-in** (OAuth). This piece reads Trakt's export files instead. Ruling: sign-in can come later if people ask for it on the feature board.

## Decisions Claude made (Tyler can override any of them)

1. **What comes across from Letterboxd:** the diary (each entry with its date, rating and rewatch flag), reviews, ratings and watched films without a diary entry, liked films, the watchlist, lists (in their order, unnumbered), and the favorite films on their profile (only if you haven't picked Five Favorites yet). Letterboxd tags have no place in Screenbuff yet, so they're left out. The parser reads nothing else from the file: email, name and location never leave the device.
2. **IMDb:** your ratings (IMDb's 1–10 becomes 0.5–5 stars by halving) and your watchlist. Episode ratings are skipped, because Screenbuff rates whole shows.
3. **Trakt:** watched movies and shows, ratings (halved like IMDb), watched episodes (as episode check-offs), and the watchlist.
4. **Imported history is quiet (spec §11):** it shows on your profile and diary, and counts toward community scores. It never appears in friends' feeds and never sends a notification. Each imported review shows a small "Imported" label.
5. **Importing twice never creates duplicates.** Every item carries a stable reference from the source file, and an item already imported is skipped. A rating or "watched" with no diary date is skipped if that title is already in your diary, so an import never overwrites what you logged in Screenbuff.
6. **Matching:** an exact ID (IMDb or TMDB, from IMDb and Trakt) always matches. A Letterboxd film matches only when the title and year agree, allowing a year off by one, since release dates vary by country. Anything else waits for you: "Find it" opens search, or "Skip".
7. **Limits:** files up to 50 MB, up to 25,000 items per import, and one import running at a time per person. A review longer than 20,000 characters is cut there. List names over 100 characters, descriptions over 1,000 and lists over 500 titles are cut to fit (piece 3's limits).
8. **The export** is a .zip with `README.txt`, `data.json` (everything, including TMDB ids, Top 5s, lists, comments and who you follow), and spreadsheets laid out like Letterboxd's own export (`diary.csv`, `reviews.csv`, `ratings.csv`, `watchlist.csv`, `lists/<name>.csv`) plus `shows.csv` and `top5.csv`. That way the history can go anywhere, including back to Letterboxd. It contains only what you made, never other people's private data.
9. **Signup gets a fourth, optional step** after streaming services: "Coming from Letterboxd?", with "Import" and "Skip for now".

## Global Constraints

- Everything in pieces 2–3's Global Constraints still applies: single `APP_NAME`, strict TypeScript, Windows + Linux scripts, RLS on every table, warm copy, no personal data in analytics, 44pt tap targets with accessible labels, US region, `can_see_user` as the one privacy rule, and shared non-UI logic in `@screenbuff/db` (or the new `@screenbuff/importers`).
- **Security-definer functions** use `set search_path = ''`, raise errors whose message equals the code, and get `revoke ... from public` plus explicit grants. Job and item rows are readable only by their owner.
- **The service role is used only inside the `import` Edge Function,** and every row it writes takes `user_id` from the job, never from the item.
- **Analytics** (names already in `docs/analytics/tracking-plan.md`): `import_started { source }`, `import_completed { source, items }`, `data_exported`. `onboarding_completed.skipped_import` now reports the truth. Never send file names, titles, review text or counts of unmatched titles by name.
- **No new secrets.** The function's background calls reuse `CATALOG_CRON_SECRET` (rename nothing in GitHub or Supabase).
- **Copy** in tests is exact as written in this plan.
- **CI has no TMDB token.** With `tmdb: null` the worker matches only from the local catalog and the match cache, so e2e tests use seeded titles.

## Review Focus

1. **A huge Letterboxd history** (10,000 diary entries, 3,000 distinct films) finishes without timing out, without hitting TMDB's rate limit into failure, and with exact counts. The worker stops at its time budget and picks up where it left off → Task 4 `worker_resumes_after_time_budget`.
2. **Real export files are messy:** a byte-order mark at the start, Windows line endings, commas and quotes and line breaks inside reviews, blank ratings, accented titles, and a film title that is only digits. Each must parse the same as the clean version → Task 1 `letterboxd_messy_csv`.
3. **Someone else's job:** no request, even one crafted by hand, can read, match, skip, cancel or kick another person's import, or make the worker write to their diary → Task 2 `import_rows_owner_only` and Task 4 `kick_rejects_other_users_job`.
4. **Re-importing the same file** (or a newer export that overlaps) adds only what's new, and never touches logs the person made in the app → Task 4 `reimport_adds_nothing_new`.
5. **Deleting your account mid-import** stops the job and leaves nothing behind: no job rows, no items, no half-written logs → Task 2 `account_deletion_removes_imports`.

---

### Task 1: The parsers (`@screenbuff/importers`)

**Files:**
- Create: `packages/importers/{package.json,tsconfig.json,vitest.config.ts}` (copy `packages/catalog`'s setup; runs in Node, browsers, React Native and Deno, so no Node-only imports)
- Create: `packages/importers/src/{types.ts,csv.ts,zip.ts,letterboxd.ts,imdb.ts,trakt.ts,detect.ts,index.ts}`
- Create: `packages/importers/src/fixtures/` (small hand-made exports: `letterboxd/` folder plus `letterboxd.zip` built from it in the test, `imdb-ratings.csv`, `imdb-watchlist.csv`, `trakt/*.json`; titles chosen from `supabase/seed.sql` so e2e can reuse them)
- Test: `packages/importers/src/{csv,letterboxd,imdb,trakt,detect}.test.ts`

**Interfaces:**
- Produces:
```ts
export type ImportSource = "letterboxd" | "imdb" | "trakt";
export type TitleRef = {
  media: "movie" | "tv";
  tmdbId?: number;           // Trakt
  imdbId?: string;           // IMDb, Trakt ("tt0111161")
  name: string;
  year: number | null;
};
export type ImportItem =
  | { kind: "log"; ref: string; title: TitleRef; watchedOn: string /* YYYY-MM-DD */; dated: boolean;
      rating: number | null; review: string | null; rewatch: boolean; liked: boolean }
  | { kind: "watchlist"; ref: string; title: TitleRef; addedOn: string }
  | { kind: "favorite"; ref: string; title: TitleRef; position: number /* 1..5 */ }
  | { kind: "list_entry"; ref: string; title: TitleRef; listKey: string; position: number; note: string | null }
  | { kind: "episodes"; ref: string; title: TitleRef; episodes: { season: number; episode: number; watchedOn: string }[] };
export type ImportList = { key: string; name: string; description: string | null };
export type ImportBundle = {
  source: ImportSource;
  items: ImportItem[];
  lists: ImportList[];
  skipped: { reason: "episode_rating" | "unsupported_type" | "bad_row"; count: number }[];
};
export class ImportFileError extends Error { code: "not_this_source" | "too_big" | "too_many_items" | "unreadable"; }
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_ITEMS = 25_000;
/** Reads a .zip, .csv or .json export of `source`. Throws ImportFileError. */
export function parseExport(source: ImportSource, fileName: string, bytes: Uint8Array): ImportBundle;
```
- `ref` values (stable across re-exports): Letterboxd diary `letterboxd:diary:<entry URI>`, other Letterboxd films `letterboxd:<file>:<film URI>`; IMDb `imdb:<rating|watchlist>:<tt id>`; Trakt `trakt:<file>:<trakt id>`. A list entry's ref adds the list key and position.

- [ ] **Step 1: Write the failing tests.** `csv.test.ts`: `letterboxd_messy_csv` (Review Focus 2): the fixture with a BOM, CRLF, a quoted review containing `,` `"` and a newline, an empty rating, `Amélie`, and a film named `1917` parses to exactly the same items as the clean fixture. `letterboxd.test.ts`:
  - `diary_entries_become_dated_logs`: rating `4.5` → `4.5`, `Rewatch` `Yes` → `rewatch: true`, `Watched Date` → `watchedOn`, `dated: true`.
  - `review_joins_its_diary_entry`: a reviews.csv row with the same entry URI fills `review` on that log, and no second log appears.
  - `rating_only_and_watched_only`: become `dated: false` logs on their file's `Date`, only for films with no diary entry.
  - `likes_mark_the_newest_log`: `liked: true` on that film's newest log, or a new undated log if the film has none.
  - Watchlist, favorites (from `profile.csv` `Favorite Films`, at most 5, in order), and `lists/*.csv` (header block skipped, positions kept, list name from the file's `Name` row) come across as specified.
  - `profile_personal_fields_are_ignored`: no output string contains the fixture's email, given name or location.
  - `wrong_file`: a zip without `diary.csv` or `ratings.csv` throws `not_this_source`.

  `imdb.test.ts`: `10` → `5`, `1` → `0.5`, `7` → `3.5`; `tvSeries` and `tvMiniSeries` → `media: "tv"`; `tvEpisode` rows are counted in `skipped` as `episode_rating`; `Date Rated` → `watchedOn` with `dated: false`; the watchlist file → watchlist items. `trakt.test.ts`: watched movies → one log per movie on `last_watched_at` (date part, UTC); `plays > 1` doesn't create extra logs; ratings are halved and joined onto the watched log; watched shows → one show log plus one `episodes` item; watchlist → watchlist items; ids carried through. `detect.test.ts`: over 50 MB → `too_big`; 25,001 items → `too_many_items`; a PNG → `unreadable`.

- [ ] **Step 2: Run** `pnpm --filter @screenbuff/importers test`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** with `papaparse` (`header: true`, `skipEmptyLines: true`, BOM stripped first) and `fflate`'s `unzipSync`. Letterboxd's list CSVs start with a version line and a header block before a blank line; find the `Position,Name,Year,URL` header and parse from there. Read only the columns named in this task.
- [ ] **Step 4: Run** the tests. Expected: PASS. `pnpm typecheck` and `pnpm lint` pass.
- [ ] **Step 5: Commit** `feat(importers): read Letterboxd, IMDb and Trakt exports`.

### Task 2: Import jobs in the database

**Files:**
- Create: `supabase/migrations/20261210000000_imports.sql`
- Test: `supabase/tests/imports.test.sql`
- Modify: `packages/db/src/database.types.ts` (regenerate)

**Interfaces:**
- Produces (tables):
  - `import_jobs (id bigint identity pk, user_id uuid → profiles on delete cascade, source text check in ('letterboxd','imdb','trakt'), status text check in ('queued','running','done','cancelled','failed') default 'queued', total int, applied int default 0, skipped int default 0, unmatched int default 0, lists jsonb not null default '[]', created_at, updated_at, finished_at timestamptz null, locked_until timestamptz null)`. A partial unique index allows one `queued`/`running` job per user.
  - `import_items (id bigint identity pk, job_id → import_jobs on delete cascade, user_id uuid not null, ref text not null, payload jsonb not null, status text check in ('pending','applied','skipped','unmatched','failed') default 'pending', skip_reason text null, title_id bigint null → titles, updated_at)`, with unique `(job_id, ref)` and an index on `(job_id, status)`.
  - `import_title_matches (key text pk, title_id bigint → titles, created_at)`: a cache shared by everyone (catalog facts only, no user data). Key: `letterboxd:<lowercased, accent-stripped name>|<year>`.
  - `logs.import_ref text null`, with a unique index `(user_id, import_ref) where import_ref is not null`.
- Produces (functions, all security definer):
  - `start_import(p_source text, p_items jsonb, p_lists jsonb) returns bigint` raises `import_running`, `too_many_items` (over 25,000) or `bad_items` (not an array of objects with a string `ref` and `kind`).
  - `import_status(p_job bigint) returns table(status, total, applied, skipped, unmatched, finished_at)`.
  - `unmatched_import_items(p_job bigint) returns table(id, kind, name, year, media)`.
  - `match_import_item(p_item bigint, p_title bigint)` puts the item back to `pending` with `title_id` set, and the job back to `queued` if it was `done`.
  - `skip_import_item(p_item bigint)`.
  - `cancel_import(p_job bigint)`.
  - `latest_import() returns bigint`: the caller's newest job, for screens reopened later.
- Not granted to anyone but `service_role`: direct table writes, and `claim_import_job(p_job bigint default null, p_lease_seconds int default 120) returns bigint`. It takes the given job, or the oldest `queued` job (or `running` job whose lease expired), sets `status='running'` and `locked_until = now() + lease`, and returns null when there's nothing to do. It uses `for update skip locked`.

- [ ] **Step 1: Write the failing pgTAP tests:**
  - `import_rows_owner_only` (Review Focus 3): another user gets nothing from every function above for your job or items (`42501`, or empty), and `select` on the tables returns only your rows.
  - `one_running_import`: a second `start_import` while one is queued raises `import_running`; after `cancel_import` it works.
  - `start_import_counts`: `total` equals the number of items, and item rows carry the caller's `user_id`.
  - `account_deletion_removes_imports` (Review Focus 5): `delete_my_account()` removes the jobs and items.
  - `claim_is_service_only`: `authenticated` can't execute `claim_import_job`.
  - `import_ref_unique`: two logs with the same `(user_id, import_ref)` fail.
- [ ] **Step 2: Run** `pnpm db:reset && pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration** to make them pass. Enable RLS on all three tables. Owners can `select` their own jobs and items. `import_title_matches` has no policies (service role only).
- [ ] **Step 4: Run** the tests. Expected: PASS. Regenerate types (`pnpm db:types`); `pnpm typecheck` passes.
- [ ] **Step 5: Commit** `feat(db): import jobs, items and the shared title-match cache`.

### Task 3: TMDB lookups for matching

**Files:**
- Modify: `packages/catalog/src/tmdb.ts`, `packages/catalog/src/tmdb.test.ts`, `packages/catalog/src/handlers/fakes.ts`
- Modify: `packages/catalog/src/handlers/catalog.ts` (export the existing ensure-title path as a function)

**Interfaces:**
- Produces on `Tmdb`:
  - `findByImdb(imdbId: string): Promise<{ media: "movie" | "tv"; tmdbId: number } | null>` uses `GET /find/{id}?external_source=imdb_id` and prefers `movie_results[0]`, then `tv_results[0]`.
  - `searchMovie(query: string, year: number | null): Promise<CatalogStub[]>` uses `GET /search/movie?query=&year=`.
  - `searchShow(query: string, year: number | null): Promise<CatalogStub[]>` uses `GET /search/tv?query=&first_air_date_year=`.
- Produces in `handlers/catalog.ts`: `ensureTitle(deps: CatalogDeps, media: MediaType, tmdbId: number): Promise<EnsureTitleResponse>`. It's the same logic `handleCatalog` uses for `ensure_title`, which now calls it.

- [ ] **Step 1: Write the failing tests** in `tmdb.test.ts`, using the existing fetch fake:
  - `findByImdb` builds the right URL and returns `{ media: "movie", tmdbId: 278 }` for a movie hit, `tv` for a show-only hit, and `null` for empty results.
  - `searchMovie` passes `year` only when it isn't null.
  - All three go through the existing 429 retry.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/catalog test`. Expected: FAIL.
- [ ] **Step 3: Implement** them, add them to `fakeTmdb`, and extract `ensureTitle`.
- [ ] **Step 4: Run** the catalog tests. Expected: PASS, with the existing `handleCatalog` tests unchanged.
- [ ] **Step 5: Commit** `feat(catalog): look titles up by IMDb id and by name and year`.

### Task 4: The import worker (logic and Edge Function)

**Files:**
- Create: `packages/importers/src/worker/{match.ts,apply.ts,run.ts,deps.ts,fakes.ts}` and their tests `match.test.ts`, `apply.test.ts`, `run.test.ts`
- Create: `supabase/functions/import/{index.ts,deno.json}`, `supabase/functions/_shared/import-db.ts`
- Modify: `supabase/config.toml` (`[functions.import] verify_jwt = false`, with a comment saying the function checks the user's token itself, as `catalog` does), `.github/workflows/deploy-db.yml` (deploy `import` too)
- Create: `.github/workflows/import-worker.yml` (every 10 minutes, POSTs to `/functions/v1/import` with `x-cron-secret`, like `catalog-refresh.yml`; this catches jobs whose chain stopped)
- Test: `packages/db/src/import-worker.integration.test.ts` (runs against the local stack with `pnpm exec supabase functions serve import` running)

**Interfaces:**
- Consumes: `ImportItem`/`ImportList` (Task 1), the tables and `claim_import_job` (Task 2), `Tmdb` lookups and `ensureTitle` (Task 3).
- Produces:
```ts
export type ImportDb = {
  claim(jobId: number | null): Promise<number | null>;
  job(jobId: number): Promise<{ id: number; userId: string; source: ImportSource; status: string; lists: ImportList[] }>;
  pendingItems(jobId: number, limit: number): Promise<{ id: number; payload: ImportItem; titleId: number | null }[]>;
  cachedMatch(key: string): Promise<number | null>;
  saveMatch(key: string, titleId: number): Promise<void>;
  localTitle(media: "movie" | "tv", name: string, year: number | null): Promise<{ id: number; tmdbId: number } | null>;
  apply(userId: string, item: ImportItem, titleId: number): Promise<{ status: "applied" | "skipped"; reason?: string }>;
  setItem(itemId: number, status: "unmatched" | "failed" | "applied" | "skipped", fields?: { titleId?: number; reason?: string }): Promise<void>;
  finishIfDone(jobId: number): Promise<"done" | "more">;   // updates counts; sets done + finished_at when nothing is pending
  release(jobId: number): Promise<void>;
};
export function matchTitle(deps: { tmdb: Tmdb | null; db: ImportDb; catalog: CatalogDeps }, ref: TitleRef): Promise<number | null>;
export function runImport(deps: WorkerDeps, jobId: number | null, budgetMs: number): Promise<{ jobId: number | null; state: "idle" | "done" | "more" }>;
```
- How a title is matched, in order: TMDB id → `ensureTitle`. IMDb id → `findByImdb` → `ensureTitle`. Then the match cache. Then `localTitle` by normalized name and year (±1). Then `searchMovie`/`searchShow`, accepting the first result whose normalized name or original name equals the item's and whose year is within ±1 → `ensureTitle`, and save the cache entry. Anything else → `unmatched`.
- How an item is applied (in SQL, inside `apply`, one transaction per item):
  - `log` inserts with `source='import'` and `import_ref = ref`, and skips (`already_imported`) on a ref conflict.
  - An undated log is skipped (`already_logged`) if the user has any log of that title.
  - A show uses the existing one-per-user show log, filling only a `null` rating or review.
  - `watched_on` is clamped to today, and `review` is cut to 20,000 characters.
  - `watchlist` → `on conflict do nothing`.
  - `favorite` → only when the user has no movie favorites at the start of the job.
  - `list_entry` → creates the job's list on first use (name and description cut to 100/1,000 characters), and stops at 500 entries (`list_full`).
  - `episodes` → `episode_watches`, ignoring conflicts.
- The Edge Function:
  - A POST `{ job_id }` with a user `Authorization` header is accepted only if the token's user owns the job (otherwise `403 { error: "forbidden" }`).
  - A POST with a correct `x-cron-secret` runs any claimable job.
  - Either way it runs `runImport` with a 100-second budget. If the result is `more`, it re-invokes itself with the cron secret through `EdgeRuntime.waitUntil(fetch(...))` before answering `202 { state }`.

- [ ] **Step 1: Write the failing unit tests** with fakes:
  - `match.test.ts`: each rung of the order above, including `letterboxd_year_off_by_one_matches`, `letterboxd_different_title_unmatched`, and `cache_hit_skips_tmdb` (the fake TMDB records no calls). With `tmdb: null`, only local and cache matches happen.
  - `run.test.ts`: `worker_resumes_after_time_budget` (Review Focus 1). With a fake clock that passes the budget after 3 items of 10, the first run returns `more` with 3 applied. A second run finishes `done` with counts 10 = applied + skipped + unmatched, and no item is processed twice.
  - `run.test.ts`: `tmdb_failure_marks_item_failed_not_job` (a TMDB 500 on one item, the rest still apply).
- [ ] **Step 2: Write the failing db integration tests** against the local stack: `reimport_adds_nothing_new` (Review Focus 4: import a fixture, import it again, the second job's items are all `skipped` and log counts are unchanged; an app-made log of the same film is untouched), `imported_log_not_in_feed_or_notifications` (a follower's `feed()` and notifications are unchanged), and `kick_rejects_other_users_job` (Review Focus 3: the function answers 403 to another user's token).
- [ ] **Step 3: Run** `pnpm --filter @screenbuff/importers test` and `pnpm --filter @screenbuff/db test:integration`. Expected: FAIL.
- [ ] **Step 4: Implement** the worker, then `import-db.ts` (Supabase service-role client, following `catalog-db.ts`), the function, the workflow and the deploy change. The function's `deno.json` maps `@screenbuff/importers` and `@screenbuff/catalog` the way `catalog/deno.json` does.
- [ ] **Step 5: Run** the tests. Expected: PASS. Also run `pnpm exec supabase functions serve import` locally once and import the Letterboxd fixture through the db helper (Task 6) by hand. Expected: the job reaches `done`.
- [ ] **Step 6: Commit** `feat: background import worker`.

### Task 5: Export

**Files:**
- Create: `supabase/migrations/20261210000001_export.sql`, `supabase/tests/export.test.sql`
- Create: `packages/db/src/export.ts`, `packages/db/src/export.test.ts`

**Interfaces:**
- Produces:
  - SQL `export_my_data() returns jsonb` (security definer, `authenticated` only). Keys: `profile` (username, display name, bio, privacy, joined), `logs` (with title name, year, media, TMDB id, season number, rating, review, spoilers, rewatch, liked, watched_on, source), `top5` (show plus ranked episodes with notes), `favorites`, `watchlist`, `lists` (with entries, notes and positions; collaborative lists you own, plus entries you added to others' lists), `comments` you wrote, `likes` you gave, `following`, `followers`, `streaming_services`, `notification_settings`. Other people appear only as usernames, and only ones the caller can see.
  - `buildExportZip(data: ExportData, today: string): Uint8Array` with `export type ExportData` matching the jsonb. Files: `README.txt`, `data.json`, `diary.csv` (`Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date`, with `Letterboxd URI` and `Tags` empty), `reviews.csv` (same plus `Review`), `ratings.csv`, `watchlist.csv`, `shows.csv`, `top5.csv`, `lists/<slugified name>.csv`.
  - `exportFileName(today: string): string` → `screenbuff-export-2026-12-10.zip`.
  - `getMyExport(client): Promise<Uint8Array>`.

- [ ] **Step 1: Write the failing tests:**
  - pgTAP `export_only_mine`: none of another user's logs or private details, and a private account I'm not approved to follow doesn't appear among `followers`/`following` usernames beyond the edges I'm part of.
  - Vitest `export_roundtrips_through_letterboxd_parser`: `buildExportZip` of a sample → `parseExport("letterboxd", ...)` from Task 1 gives back the same movie logs, ratings, reviews and watchlist. This proves the "go anywhere" promise.
  - Vitest `csv_escapes_reviews`: a review with commas, quotes and newlines survives.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** (`fflate` `zipSync`, `papaparse` `unparse`).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: download all your data`.

### Task 6: Shared data layer for imports

**Files:**
- Create: `packages/db/src/imports.ts`, `packages/db/src/imports.integration.test.ts`
- Modify: `packages/db/src/index.ts`, `packages/db/package.json` (depend on `@screenbuff/importers`)

**Interfaces:**
- Produces:
```ts
export type ImportProgress = { status: "queued" | "running" | "done" | "cancelled" | "failed"; total: number; applied: number; skipped: number; unmatched: number };
export class ImportError extends Error { code: "import_running" | "too_many_items" | "bad_items" | "not_found" | "unavailable"; }
export async function startImport(client: Client, bundle: ImportBundle): Promise<number>;   // start_import, then kicks the function (a kick failure is ignored: the cron catches it)
export async function getImportProgress(client: Client, jobId: number): Promise<ImportProgress>;
export async function getLatestImport(client: Client): Promise<number | null>;
export async function getUnmatched(client: Client, jobId: number): Promise<{ id: number; name: string; year: number | null; media: "movie" | "tv" }[]>;
export async function matchItem(client: Client, itemId: number, titleId: number): Promise<void>;  // then kicks again
export async function skipItem(client: Client, itemId: number): Promise<void>;
export async function cancelImport(client: Client, jobId: number): Promise<void>;
export const IMPORT_POLL_MS = 2000;
export function importSummary(p: ImportProgress): string;  // exact copy below
```
- `importSummary` copy:
  - `queued`/`running`: `Importing… ${applied + skipped + unmatched} of ${total}`.
  - `done`: `Done! ${applied} added to your diary.`, plus ` ${unmatched} need a hand.` when `unmatched > 0`.
  - `cancelled`: `Import stopped.`
  - `failed`: `Something went wrong with this import. Try again in a little while.`

- [ ] **Step 1: Write the failing tests:** each function against the local stack using Task 1's Letterboxd fixture, the four `importSummary` strings, and `import_running` mapping to `ImportError("import_running")`.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/db test:integration`. Expected: FAIL.
- [ ] **Step 3: Implement.** The kick is `client.functions.invoke("import", { body: { job_id } })`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): start, follow and finish an import`.

### Task 7: UI components

**Files:**
- Create in `packages/ui/src/components/`: `ImportSourceCard.tsx`, `ImportProgressCard.tsx`, `UnmatchedRow.tsx`, plus an "Imported" label option on the existing review and diary components (`ReviewCard`/`DiaryRow`: new prop `imported?: boolean`)
- Test: `packages/ui/src/imports.test.tsx`

**Interfaces:**
- Produces:
  - `ImportSourceCard { source: ImportSource | "serializd"; onChoose?: () => void; comingSoon?: boolean }`. It shows the name, the "how to get your file" text below, and a "Choose file" button. When `comingSoon`, it shows the text "Coming soon" and no button.
  - `ImportProgressCard { progress: ImportProgress; onCancel?: () => void }` shows `importSummary`, a progress bar, and "Stop import" while running.
  - `UnmatchedRow { name: string; year: number | null; onFind: () => void; onSkip: () => void }` with buttons "Find it" and "Skip", labelled `Find ${name}` / `Skip ${name}` for screen readers.
- How-to copy (exact):
  - Letterboxd: `On letterboxd.com, open Settings → Data → Export your data. You'll get a .zip file. Choose it here.`
  - IMDb: `On imdb.com, open Your ratings, then the ⋯ menu → Export. You'll get a .csv file. Your watchlist exports the same way.`
  - Trakt: `On trakt.tv, open Settings → Data and export your data. You'll get a .zip file. Choose it here.`
  - Serializd: `Coming soon`

- [ ] **Step 1: Write the failing render tests:** the copy above, `comingSoon` hiding the button, the progress text for each status, the accessible labels, and `imported` showing the text "Imported".
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/ui test`. Expected: FAIL.
- [ ] **Step 3: Implement** with existing tokens and components (Card, Button, Body, Badge).
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): import cards and the Imported label`.

### Task 8: Web: import, export, signup step

**Files:**
- Create: `apps/web/app/settings/import/{page.tsx,ImportView.tsx}`, `apps/web/app/settings/export/{page.tsx,ExportView.tsx}`, `apps/web/app/welcome/import/page.tsx`
- Modify: `apps/web/app/settings/account/AccountSettings.tsx` (links "Import your history" and "Download your data"), `apps/web/app/welcome/services/ServicesForm.tsx` (next step is `/welcome/import`), the review page and diary (pass `imported`), `apps/web/e2e/helpers.ts` (`skipSetup` also skips the import step)
- Test: `apps/web/e2e/import-export.spec.ts`

**Requirements:**
- `/settings/import`:
  - Heading "Import your history".
  - Three source cards plus Serializd "Coming soon". Choosing a file reads it in the browser (`File.arrayBuffer`) and calls `parseExport` and then `startImport`.
  - `ImportFileError` copy:
    - `not_this_source`: `That doesn't look like a ${Source} export. Check you picked the right file.`
    - `too_big`: `That file is over 50 MB. Export again, or try the separate files inside the .zip.`
    - `too_many_items`: `That's more than 25,000 items, more than one import can take. Email us and we'll help.`
    - `unreadable`: `We couldn't read that file.`
  - `import_running` → `You already have an import running.`, with the running job shown.
  - While running, the page polls every `IMPORT_POLL_MS` and shows `You can leave this page. We'll keep going.`
  - When done, it lists unmatched items with `UnmatchedRow`. "Find it" opens the existing search, limited to titles, in a dialog, and picking one calls `matchItem`.
  - Reopening the page shows `getLatestImport`'s job.
- `/settings/export`:
  - Heading "Download your data".
  - Body: `Everything you've added to Screenbuff: your diary, reviews, lists and more, as spreadsheets and one JSON file.`
  - Button "Download my data" downloads `exportFileName(today)`, built in the browser.
- `/welcome/import`:
  - Heading "Coming from Letterboxd?"
  - Body `Bring your diary, ratings and watchlist with you. It takes a minute.`
  - "Import" → `/settings/import?from=welcome`, with a "Continue" button to Home after the job starts. "Skip for now" → Home.
  - Sends `onboarding_completed { skipped_import }` truthfully.
- Analytics: `import_started { source }` when the job starts, `import_completed { source, items: applied }` when the page sees `done`, `data_exported` on download.

- [ ] **Step 1: Write the failing e2e tests** (2 workers at most):
  - `letterboxd_import_end_to_end`: upload the fixture zip (`setInputFiles`), see "Done! N added to your diary.", and the imported film is in the diary with the "Imported" label.
  - `unmatched_find_and_skip`: the fixture's deliberately unknown film shows in the unmatched list; "Skip" removes it.
  - `wrong_file_message`: an IMDb CSV in the Letterboxd card shows the exact `not_this_source` copy.
  - `export_download`: the download's file name matches and its `diary.csv` contains the logged film.
  - `welcome_import_step_skippable`.
- [ ] **Step 2: Run** `pnpm --filter web e2e --workers=2 import-export`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the whole web e2e suite (`--workers=2`). Expected: all pass.
- [ ] **Step 5: Commit** `feat(web): import your history, download your data`.

### Task 9: Mobile: import, export, signup step

**Files:**
- Create: `apps/mobile/app/settings/import.tsx`, `apps/mobile/app/settings/export.tsx`, `apps/mobile/app/welcome/import.tsx`
- Modify: `apps/mobile/package.json` (`npx expo install expo-document-picker expo-sharing`), `apps/mobile/app/settings/account.tsx` (the two links), `apps/mobile/app/welcome/services.tsx` (next step), the review screen and diary (pass `imported`), `apps/mobile/.maestro/common/skip_setup.yaml` (skip the new step too)
- Create: `apps/mobile/.maestro/import_and_export.yaml`

**Requirements:** The same screens, copy and analytics as Task 8.
- Choose the file with `DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true })` and read it with `expo-file-system` as bytes.
- Export writes the zip to the cache directory and opens `Sharing.shareAsync` (on iPhone, "Save to Files" is in that sheet).
- "Find it" opens the search screen in a picking mode that returns the chosen title.

- [ ] **Step 1: Write the Maestro flow** `import_and_export` (it can't pick a file on the test phone): Settings → Account → "Import your history" shows the four cards with "Coming soon" on Serializd, then Back, then "Download my data" opens the share sheet (`assertVisible` on the sheet, then press Back). Signup's new step is skipped in `skip_setup.yaml`.
- [ ] **Step 2: Implement** the screens.
- [ ] **Step 3: Run** `pnpm --filter mobile typecheck`, `pnpm --filter mobile test` and the Android export check (`pnpm --filter mobile exec expo export --platform android`). Expected: pass. Maestro runs in CI.
- [ ] **Step 4: Commit** `feat(mobile): import your history, download your data`.

### Task 10: Docs and go-live notes

**Files:**
- Modify: `docs/runbook.md` (new "Before piece 4 goes live" section: merge the backend pull request, wait for `deploy-db`, which now deploys the `import` function, then merge the rest. A note on the `import-worker` workflow and what a stuck import looks like: GitHub → Actions → `import-worker`, and `import_jobs` rows stuck in `running`. Live check: export from your own Letterboxd and import it; download your data and open `diary.csv`.)
- Modify: `docs/analytics/tracking-plan.md` (`onboarding_completed.skipped_import` is now real; Serializd isn't a source yet)
- Modify: `CLAUDE.md` (Status: piece 4 in progress with this plan)

- [ ] **Step 1: Write the docs** in the existing plain-language style.
- [ ] **Step 2: Run** `pnpm exec prettier --check docs CLAUDE.md`. Expected: pass.
- [ ] **Step 3: Commit** `docs: piece 4 go-live steps`.
