# Stats, Wrapped, Share Cards and SEO Implementation Plan (Piece 7)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- **Stats:** every profile gets a Stats tab showing hours watched, films and shows, how the person rates, their top genres, actors and directors, movies vs TV, and month by month. Anyone who can see the profile can see it.
- **Wrapped:** each December, people can play their year as five story slides and share any slide.
- **Share cards:** one tap turns a review, a Top 5, a list, Five Favorites or a Wrapped slide into a branded image, in story (9:16) or square shape, for Instagram, TikTok, X or anywhere else.
- **Search engines:** public pages get proper link previews, a sitemap, structured data and a new "best episodes, ranked by fans" page, ready to switch on once the real domain is connected.

**Architecture:**
- **Stats and Wrapped are computed in the database.** Two security-definer functions return one JSON object each, and both use `can_see_user`, the existing privacy rule. Stats follow profile visibility. Wrapped is only ever the caller's own.
- **Share cards are images drawn on the web server** with Next.js `ImageResponse` (`next/og`), at `/card/...` addresses. The website and the phone app both use the same addresses: the phone downloads the PNG with the person's sign-in token and hands it to the system share sheet. So there's one card design to build and test, and the same images become link previews when someone pastes a Screenbuff link anywhere.
- **SEO is plain Next.js:** `metadataBase`, per-page Open Graph and Twitter tags, `robots.ts`, `sitemap.ts` and JSON-LD. One setting turns indexing on when the domain is ready.

**Tech Stack:** The same as pieces 2–5, plus:
- `next/og` (part of Next.js) for the card images;
- the static `@fontsource` font packages for Gabarito, Figtree, Newsreader and JetBrains Mono. The card renderer can't read the variable `.woff2` files the site uses, so it needs these.

No new services, accounts or secrets.

**Spec:** `docs/superpowers/specs/2026-11-10-marquee-design.md`:
- §4 "Stats & sharing";
- §4 "Public profiles with a shareable web URL";
- §8 items 3 and 4 (sharing loops and SEO);
- §9 (share-card posts and SEO traffic are the main ways people find the app);
- §11 Privacy (private accounts are left out of SEO pages).

Design:
- `docs/design/claude-design-brief.md` §C 17, §F 23–24 and §I 30–32;
- `docs/design/system/share_cards/` (the review and Top 5 cards);
- `docs/design/system/ui_kits/mobile/Wrapped.jsx` and `ProfileTabs.jsx` (`StatsTab`);
- `docs/design/system/ui_kits/web/WebScreens.jsx` (the Stats section);
- `docs/design/system/components/stats/` (`StatTile`, `BarList`, `RatingHistogram`, `WrappedCard`).

**Built on pieces 2–5:** their plans' Global Constraints still apply (`2026-11-25-logging-core.md`, `2026-11-26-lists-and-social.md`, `2026-12-09-import-export.md`, `2026-12-10-safety-tools.md`).

**Tyler's decisions (2026-12-12):**
1. **Stats visibility:** anyone who can see the profile can see its stats.
2. **Wrapped timing:** a year's Wrapped opens on 1 December of that year and stays playable afterwards. Before then there's nothing to play for the current year. Staff can open it early, so Tyler can check it before it goes out.
3. **Card shapes:** story (1080×1920) and square (1080×1080).

**Not in this piece (on purpose):**
- **Supporter-tier "advanced stats"** (piece 9).
- **Recommendation cards** (piece 6).
- **Streaming and box-office facts on cards** (piece 8).
- **Automated faceless content** for social accounts (a go-to-market job after launch).
- **Pushing Wrapped with notifications** (piece 10 adds push).
- **Submitting the sitemap to Google Search Console.** That's a job for Tyler once the domain is connected, and it's in the runbook (Task 9).

## Decisions Claude made (Tyler can override any of them)

1. **Counts and hours.**
   - "Films" and "Shows" count different titles logged, so a rewatch doesn't add a film, but it does add its hours.
   - Imported history counts (spec §11).
   - **Hours watched** for a movie is its runtime for each log.
   - For a show, hours come from what the person has told us, in this order:
     - episodes they checked off (each counted once, in the year it was checked);
     - otherwise, "watched through season N" on the show log (every aired episode of seasons 1 to N);
     - otherwise, for a show log, every aired episode;
     - otherwise, for season logs only, the episodes of those seasons.
   - An episode with no runtime uses the show's typical episode length, and if that's unknown too it counts 0.
   - Hours are shown rounded down ("412h"). Under 1 hour shows "<1h".
2. **Top actors** are people billed in the first 10 cast places, ranked by how many different titles they're in among everything the person logged. **Top directors** are crew credited "Director" (movies) or "Creator" (shows). Each list shows the top 5, and only people who appear at least twice; otherwise that section is left out. **Top genres** shows the top 5 genres by titles logged.
3. **Time range:** the Stats tab shows "All time" by default, with a year picker listing each year that has logs. "Month by month" only shows for a single year: twelve bars of logs per month.
4. **The Wrapped slides**, in order (the copy is exact, and `{}` marks a value):
   1. **Overline** `Your {year}`. **Value** `{n}`. **Label** `movies and shows logged`. Plus the sticker `top {p}%` when decision 5 allows it.
   2. **Overline** `Time in the dark`. **Value** `{hours}h`. **Label** `That's {days} full days.` when hours ≥ 48, otherwise `That's a lot of popcorn.`
   3. **Overline** `Your top genre`. **Value** `{genre, lower case}`. **Label** `{n} of them.`
   4. **Overline** `Your #1 episode`. **Value** `S{s} E{e}`. **Label** `{episode name}, {show name}`. It uses the rank-1 pick from the person's show review logged most recently that year. With no Top 5 that year it becomes **Overline** `Your top rated`, **Value** `{rating}★`, **Label** `{title name}` (their highest rating that year, the latest one if tied).
   5. **Overline** `That was your year`. **Value** `encore`. **Label** `Share it, then go watch something.` With the button `Share your Wrapped`.

   A slide without data (no genres, no ratings) is skipped. A year with no logs has no Wrapped. Tones alternate accent, surface, sticker, surface, accent, as in the design.
5. **The "top X%" sticker** only shows when at least 200 people logged something that year and the person is in the top 25% by count. It's rounded up to the nearest whole percent, with a minimum of 1%. It compares counts only and never names anyone.
6. **"1 December" is US Eastern time** (the app is US-only). Past years open at any time. A future year is refused.
7. **Spoilers never appear on cards.** A review marked as containing spoilers shows the rating and `Contains spoilers` instead of the text. Review text over 280 characters is cut at a word boundary with "…". A review whose text a moderator removed gets a rating-only card.
8. **Cards follow the same privacy as the page.** A card of anything the viewer can't see gives 404. Signed-out requests (link previews) only ever get public content. Public cards may be cached for 5 minutes. Anything drawn with someone's sign-in is never cached.
9. **Card branding:** the `APP_NAME` wordmark, the person's `@username`, and the site's host name (from `SITE_URL`). Posters come from TMDB at `w500`. A missing poster draws the coloured title block from the design's review card.
10. **Search engines stay out until the domain is ready.** A new public setting, `SITE_URL` (default `https://screenbuff.vercel.app`), sets every absolute link. A second setting, `SITE_INDEXING` (default `false`), decides whether `robots.txt` allows crawling and whether pages carry `noindex`. Preview deployments are always `noindex`. Turning it on is a runbook step (Task 9), so Google doesn't index the temporary vercel.app address and then have to move.
11. **The new page `/tv/{slug}/best-episodes`:** "The {n} best episodes of {Show}, ranked by fans", with `n` = min(5, ranked episodes).
    - It lists up to 10 episodes, each with its share and number of fans, plus a short "How this works" line and the "Join" call to action.
    - It needs at least 3 people's Top 5s. Until then it says `Not enough fan picks yet. Be one of the first.` and is `noindex`.
    - The show page links to it from its Best Episodes section.
12. **Private accounts** never appear in the sitemap, and their pages carry `noindex` even for people allowed to see them.

## Global Constraints

- Everything in pieces 2–5's Global Constraints still applies:
  - a single `APP_NAME`;
  - strict TypeScript, and scripts that work on Windows and Linux;
  - RLS on every table;
  - warm copy, and no personal data in analytics;
  - 44pt tap targets with accessible labels;
  - the US region, and the design system as the visual source;
  - shared logic that isn't UI lives in `@screenbuff/db`.
- **One privacy rule:** stats and cards decide visibility only through `can_see_user` (database) or the RLS-filtered queries the pages already use. No new "can the viewer see this person" check.
- **Security-definer functions** use `set search_path = ''`, raise errors whose message equals the code, and get `revoke ... from public` plus explicit grants. Hidden and missing look the same: `42501` from the database, 404 from card routes.
- **Exact sizes:** story cards are 1080×1920 and square cards 1080×1080. The link-preview image (Open Graph) is 1200×630.
- **Analytics** (add to `docs/analytics/tracking-plan.md`):
  - `stats_viewed { own: boolean }`;
  - `wrapped_opened { year }`;
  - `wrapped_slide_shared { slide: 1-5 }`;
  - `share_card_created { kind: "review" | "top5" | "list" | "favorites" | "wrapped", shape: "story" | "square", method: "share" | "download" | "copy_link" }`.

  Never send usernames, titles or text.
- **Copy** in tests is exact as written in this plan.

## Review Focus

1. **Stats and cards never leak a hidden person.** For a private account (to someone who isn't a follower), a blocked pair (both ways), a suspended account, and a signed-out visitor:
   - `profile_stats` raises `42501`;
   - every `/card/...` route returns 404;
   - the profile's Stats tab shows the existing hidden state.
   - Wrapped is never anyone's but the caller's.

   → Task 1 `stats_follow_privacy`, Task 2 `wrapped_is_own_only`, Task 5 `cards_follow_privacy`.
2. **Empty and odd data don't break anything.** This covers a person with zero logs, titles with no runtime or genres, a show with no episode data, only season logs, and only imported logs. Stats show zeros or leave sections out, never `NaN`, `null` or an error. Wrapped for such a year skips the slides it can't fill. → Task 1 `stats_empty_and_sparse`, Task 3 `formatHours` and `wrappedSlides` tests.
3. **Card text stays inside the card.** These all render without overflowing or failing: a 20,000-character review, emoji, right-to-left text, a 300-character title or list name, a username at the 20-character limit, and a missing poster. → Task 5 `card_text_fits`.
4. **Wrapped opens at the right moment.**
   - Before 1 December US Eastern, the current year is refused for non-staff (`wrapped_not_ready`) and allowed for staff.
   - From then on it opens, and past years always open.
   - A future year is refused.
   - A year with no logs gives `no_logs`.

   → Task 2 `wrapped_opens_on_time`, Task 3 `wrappedAvailable`.
5. **Spoilers and removals stay hidden on cards and previews.** A spoiler review's card and its link preview never contain the text, and the same holds for a review whose text was removed. → Task 5 `cards_hide_spoilers`.

---

### Task 1: Stats in the database

**Files:**
- Create: `supabase/migrations/20261213000000_stats.sql`
- Test: `supabase/tests/stats.test.sql`
- Modify: `packages/db/src/database.types.ts` (regenerate)

**Interfaces:**
- Produces `public.profile_stats(p_username text, p_year int default null) returns jsonb`, a security-definer `stable` function, granted to `anon, authenticated`.
  - It raises `42501` when there's no such user, or when `not public.can_see_user(owner)`.
  - `p_year` null means all time.
  - Shape (keys always present):

    ```
    { films: int, shows: int, episodes: int,
      minutes: { movies: int, tv: int },
      ratings: int[10],            -- counts for 0.5 … 5.0
      genres: [{ name, count }],   -- top 5
      actors: [{ id, name, count }], directors: [{ id, name, count }],  -- top 5, count ≥ 2
      months: int[12] | null,      -- logs per month when p_year is set
      years: int[] }               -- years with logs, newest first
    ```
- Produces `public.stats_minutes_for_show(p_user uuid, p_title bigint, p_year int)`, which is internal and not granted. It applies decision 1's order for one show.

- [ ] **Step 1: Write the failing pgTAP tests:**
  - `stats_counts_and_hours`: a person with 2 logs of the same 120-minute movie (one a rewatch) has `films` 1 and `minutes.movies` 240.
    - A show with 3 checked-off 50-minute episodes adds 150 to `minutes.tv`, even though its show log says "through season 2".
    - Another show with "through season 1" and no check-offs counts only season 1's aired episodes.
    - A third show with neither counts all aired episodes, and episodes with no runtime use the show's runtime.
  - `stats_year_filter`: `p_year` 2025 counts only logs and check-offs dated 2025, and `months` has the right month buckets. `years` lists each year with logs, newest first.
  - `stats_top_lists`:
    - genres are ranked by distinct titles;
    - an actor billed 11th or later isn't counted;
    - a director in only one logged title is left out;
    - "Creator" credits count as directors for shows.
  - `stats_empty_and_sparse` (Review Focus 2): a user with no logs gets zeros, `ratings` of ten zeros, empty lists and `years` `{}`. A title with no runtime or genres adds nothing, and no value is ever null.
  - `stats_follow_privacy` (Review Focus 1): `42501` for a private account to a non-follower and to anon, for a block either way, and for a suspended account. It works for an accepted follower and for the person themself.
- [ ] **Step 2: Run** `pnpm db:reset && pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** the tests. Expected: PASS. Then `pnpm db:types`; `pnpm typecheck` passes.
- [ ] **Step 5: Commit** `feat(db): profile stats`.

### Task 2: Wrapped in the database

**Files:**
- Create: `supabase/migrations/20261213000001_wrapped.sql`
- Test: `supabase/tests/wrapped.test.sql`
- Modify: `packages/db/src/database.types.ts` (regenerate)

**Interfaces:**
- Produces `public.my_wrapped(p_year int) returns jsonb`, a security-definer function granted to `authenticated` only. It always uses `auth.uid()`; it takes no username.
  - It raises `not_authenticated`, plus `wrapped_not_ready` (current year before 1 December, US Eastern, unless `is_staff()`; or a future year) and `no_logs`.
  - Shape:

    ```
    { year, logged: int, minutes: int, percentile: int | null,
      top_genre: { name, count } | null,
      top_episode: { season, episode, name, show } | null,
      top_rated: { name, rating } | null }
    ```
- Produces `public.my_wrapped_years() returns int[]`: the years the caller can open now, newest first, granted to `authenticated`.
- "Today" comes from an internal helper, `public.wrapped_today() returns date` (not granted). It returns `current_setting('screenbuff.today', true)::date` when that is set, otherwise `(now() at time zone 'America/New_York')::date`. Only a direct SQL session can set `screenbuff.today` (the app's requests can't), so the tests use it to pick the day. There's no extra parameter.

- [ ] **Step 1: Write the failing pgTAP tests:**
  - `wrapped_opens_on_time` (Review Focus 4):
    - With today at 30 November 2026, the year 2026 raises `wrapped_not_ready` for a normal account and works for staff.
    - At 1 December 2026 it works for both.
    - 2025 works on any day, and 2027 raises `wrapped_not_ready`.
    - A year with no logs raises `no_logs`.
  - `wrapped_values`:
    - `logged` counts every log that year (rewatches too);
    - `minutes` matches `profile_stats` for the same year;
    - `top_episode` is the rank-1 pick of the show review logged most recently that year;
    - `top_rated` breaks ties by the latest log.
  - `wrapped_percentile`: with fewer than 200 people active that year, `percentile` is null. With 200 seeded people, someone in the top 10% gets 10 and someone at the median gets null.
  - `wrapped_is_own_only` (Review Focus 1): there's no way to ask for anyone else's (no username parameter). Anon can't call it (`42501`).
- [ ] **Step 2: Run** `pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** the tests. Expected: PASS. Then `pnpm db:types`.
- [ ] **Step 5: Commit** `feat(db): wrapped`.

### Task 3: Shared data layer

**Files:**
- Create: `packages/db/src/stats.ts`, `packages/db/src/wrapped.ts`, `packages/db/src/share.ts`, plus their tests
- Modify: `packages/db/src/profile-tabs.ts` (add `"Stats"` after `"Lists"`), `packages/db/src/index.ts`, `packages/config/src/env.ts` (`SITE_URL`, `SITE_INDEXING`), `apps/web/.env.example`, `apps/mobile/.env.example`, `.env.example`

**Interfaces:**
- `getProfileStats(client, username, year?: number): Promise<ProfileStats | null>`. It returns null on `42501`.
- `formatHours(minutes: number): string`: 0 → `"0h"`, 59 → `"<1h"`, 24720 → `"412h"`, 1_234_567 → `"20,576h"`.
- `ratingBuckets(stats)` maps to `RatingHistogram`'s `counts` prop. `genreBars(stats)` and `movieTvBars(stats)` map to `BarList` items. Labels: `Movies`, `TV`.
- `getWrapped(client, year): Promise<Wrapped>`, which throws `WrappedError("not_ready" | "no_logs")`. `getWrappedYears(client): Promise<number[]>`.
- `wrappedSlides(w: Wrapped): WrappedSlide[]`, with `WrappedSlide = { tone: "accent" | "surface" | "sticker", overline, value, label, sticker?: string, last?: true }`. It builds decision 4's copy, skipping slides without data.
- `wrappedAvailable(year: number, todayEastern: string, isStaff: boolean): boolean`, the same rule as the database, so the apps can show or hide the entry card.
- `cardUrl(card: CardRef, shape: "story" | "square" | "link"): string`, built from `SITE_URL`. `CardRef =`
  - `{ kind: "review", logId }`
  - `| { kind: "top5", logId }`
  - `| { kind: "list", listId }`
  - `| { kind: "favorites", username, media: "movie" | "tv" }`
  - `| { kind: "wrapped", year, slide: 1-5 }`

  Paths: `/card/review/{logId}`, `/card/top5/{logId}`, `/card/list/{listId}`, `/card/favorites/{username}/{media}`, `/card/wrapped/{year}/{slide}`, each with `?shape=`.
- `reviewCardText(review: string | null, containsSpoilers: boolean): string | null`. It returns null for spoilers or no text, and cuts at 280 characters at a word boundary with "…".

- [ ] **Step 1: Write the failing tests** for every function above, including:
  - Review Focus 2: `formatHours(0)`, and `wrappedSlides` with `top_genre` null drops slide 3 and with both `top_episode` and `top_rated` null drops slide 4;
  - Review Focus 4: `wrappedAvailable(2026, "2026-11-30", false)` is false, `(2026, "2026-12-01", false)` is true, `(2026, "2026-11-30", true)` is true, `(2027, "2026-12-31", true)` is false;
  - `reviewCardText` with a 20,000-character review, a spoiler, and emoji at the cut point.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/db test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): stats, wrapped and share-card helpers`.

### Task 4: UI components

**Files:**
- Create in `packages/ui/src/components/`: `StatTile.tsx`, `BarList.tsx`, `WrappedCard.tsx`, `WrappedPlayer.tsx`, `StatsView.tsx`, `ShareSheet.tsx`
- Modify: `index.ts`, and the component tests

**Interfaces:**
- `StatTile`, `BarList` and `WrappedCard` follow `docs/design/system/components/stats/*.jsx` and their `.d.ts` props exactly. `RatingHistogram` already exists.
- `StatsView({ stats, year, years, onYearChange, wrappedEntry?: { year, onPlay } })` shows these sections:
  - the tiles `Films`, `Shows` and `Watched`;
  - `How you rate` (a visitor sees `How {first name} rates`);
  - `Top genres`;
  - `Favorite actors`;
  - `Favorite directors`;
  - `Movies vs TV`, with the caption `Hours watched`;
  - `Month by month`, only for a single year;
  - the year picker (`All time`, then the years);
  - and, when `wrappedEntry` is set, the accent entry card from `ProfileTabs.jsx`: `{year}`, `Your year, wrapped`, `Five slides. Takes a minute.` and `Play`.

  Empty sections are left out, and a person with no logs sees `Nothing logged yet.` (their own: `Log something and your stats start here.`).
- `WrappedPlayer({ slides, onClose, onShare(slideIndex) })` follows `Wrapped.jsx`:
  - progress bars, and `Close`;
  - tap the left 35% to go back and the right 65% to go on;
  - `Tap to continue`;
  - a `Share this slide` button on every slide, plus `Share your Wrapped` on the last;
  - the arrow keys on the web.

  The tap zones have accessible labels `Previous` and `Next`.
- `ShareSheet({ previewUrl, shape, onShapeChange, onShare, onDownload?, onCopyLink?, busy })` shows the card preview image, a `Story` / `Square` toggle, and the buttons `Share`, `Download image` (web) and `Copy link`.

- [ ] **Step 1: Write the failing tests:**
  - each component renders without development warnings;
  - `StatsView` leaves out a section whose data is empty and shows `Nothing logged yet.` for zero logs;
  - `WrappedPlayer` moves forward and back and calls `onClose` after the last slide;
  - `ShareSheet` switches shape;
  - every control has an accessible label.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/ui test`. Expected: FAIL.
- [ ] **Step 3: Implement** with tokens from the design system only.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): stat tiles, bar lists, wrapped player, stats view and share sheet`.

### Task 5: Share-card images

**Files:**
- Create in `apps/web/app/card/`:
  - `review/[logId]/route.tsx`
  - `top5/[logId]/route.tsx`
  - `list/[id]/route.tsx`
  - `favorites/[username]/[media]/route.tsx`
  - `wrapped/[year]/[slide]/route.tsx`
- Create in `apps/web/lib/cards/`:
  - `render.tsx`: the shared layouts for story, square and link;
  - `fonts.ts`: loads the static `.woff` files once;
  - `client.ts`: a Supabase client from the cookie session or an `Authorization: Bearer` header.
- Create: `apps/web/e2e/cards.spec.ts`
- Modify: `apps/web/package.json` (add `@fontsource/gabarito`, `@fontsource/figtree`, `@fontsource/newsreader`, `@fontsource/jetbrains-mono`)

**Interfaces:**
- Each route is a `GET` handler. It reads `?shape=story|square|link` (default `story`), loads its data through `@screenbuff/db` with the client from `client.ts` (so RLS and `can_see_user` decide), and returns `image/png`.
  - Anything missing or hidden gives 404 with no body.
  - The Wrapped route requires a sign-in, and uses `my_wrapped` (a 401 response signed out).
- Layouts follow `docs/design/system/share_cards/review.html` and `top5.html`, scaled to each shape. The list card shows up to 4 posters plus the name and count. The favorites card shows the five posters in a row with `{name}'s five favorite {films|shows}`. Each Wrapped slide is that slide's `WrappedCard`.
- Headers:
  - `Cache-Control: public, max-age=300, s-maxage=300` when drawn without a sign-in;
  - `private, no-store` when drawn with one;
  - `Content-Disposition: inline; filename="screenbuff-{kind}.png"`.

- [ ] **Step 1: Write the failing e2e tests** (`cards.spec.ts`, using seeded accounts):
  - `card_sizes`: each kind returns 200 `image/png` at 1080×1920 for `story`, 1080×1080 for `square` and 1200×630 for `link`. Read the PNG width and height from its header bytes.
  - `cards_follow_privacy` (Review Focus 1):
    - a private account's review card is 404 signed out and for a non-follower, and 200 for a follower (cookie) and for the owner (bearer token);
    - a blocked pair gets 404 both ways;
    - the Wrapped route is 401 signed out.
  - `cards_hide_spoilers` (Review Focus 5): a spoiler review's card is drawn from data without the text. Test it through `reviewCardText` and a render-props snapshot that doesn't contain the review.
  - `card_text_fits` (Review Focus 3): a 20,000-character review, emoji, Arabic text, a 300-character list name, a 20-character username and a title with no poster all return 200.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/web e2e cards`. Expected: FAIL.
- [ ] **Step 3: Implement.** Fetch posters from `image.tmdb.org/t/p/w500` with a 3-second timeout, and fall back to the coloured block if they fail.
- [ ] **Step 4: Run** the e2e tests and the whole web suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): share-card images`.

### Task 6: Search engines and link previews

**Files:**
- Create: `apps/web/app/robots.ts`, `apps/web/app/sitemap.ts`, `apps/web/lib/seo.ts` (JSON-LD builders and `indexable()`), `apps/web/app/tv/[id]/best-episodes/page.tsx`, `apps/web/e2e/seo.spec.ts`
- Modify:
  - `apps/web/app/layout.tsx` (`metadataBase` from `SITE_URL`, default Open Graph and Twitter tags, `robots` from `indexable()`);
  - `apps/web/app/components/titleRoute.tsx`;
  - the person, review, list, profile and title pages (`generateMetadata`: canonical, description, Open Graph image = the matching `link` card, or the poster for titles and people; `noindex` per decisions 10–12; JSON-LD);
  - the show page's Best Episodes section (a link to the new page).

**Interfaces:**
- `indexable(): boolean` is `SITE_INDEXING === "true" && VERCEL_ENV !== "preview"`.
- `robots.ts` returns `allow: "/"`, with `/admin`, `/settings`, `/home`, `/notifications`, `/card` and `/welcome` disallowed, plus the sitemap link when `indexable()`. Otherwise it disallows everything.
- `sitemap.ts` uses `generateSitemaps`, with at most 45,000 addresses per file, signed out (so only public things appear):
  - every movie and show page;
  - each show's best-episodes page that passes decision 11's threshold;
  - person pages of people in at least one title;
  - public profiles with a username;
  - public lists;
  - reviews with text from public profiles.

  It uses `lastModified` where a row has `updated_at`.
- JSON-LD:
  - `Movie` or `TVSeries`, with `aggregateRating` only with 5 or more ratings;
  - `Person`;
  - `Review`, with `author`, `reviewRating` and `itemReviewed`;
  - `ItemList` on the best-episodes page;
  - `ProfilePage` for profiles.

  Never on private or hidden content.
- The best-episodes page title is `The {n} best episodes of {Show}, ranked by fans · {APP_NAME}`.

- [ ] **Step 1: Write the failing e2e tests** (`seo.spec.ts`):
  - `robots_follows_setting`: with indexing off, `/robots.txt` disallows `/`. With it on (test server env), it allows `/`, disallows `/admin`, and lists the sitemap.
  - `previews_on_public_pages`: a movie page, a public review, a public list and a public profile have `og:title`, `og:image` (an absolute `SITE_URL` address that returns 200) and `link rel=canonical`.
  - `private_never_indexed` (decision 12): a private profile's page has `noindex` and no `og:image` card, and it isn't in the sitemap.
  - `best_episodes_page`: with 3 seeded Top 5s it ranks the episodes like `best_episodes()` and has `ItemList` JSON-LD. With 2 it shows `Not enough fan picks yet. Be one of the first.` and `noindex`.
  - `spoiler_preview_hidden` (Review Focus 5): a spoiler review's `og:description` doesn't contain its text.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/web e2e seo`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the e2e tests and the whole web suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): link previews, sitemap, structured data and the best-episodes page`.

### Task 7: Web screens

**Files:**
- Create: `apps/web/app/u/[username]/StatsTab.tsx`, `apps/web/app/wrapped/[year]/page.tsx`, `apps/web/app/components/ShareButton.tsx`, `apps/web/e2e/stats-share.spec.ts`
- Modify: `apps/web/app/u/[username]/page.tsx` and `ProfileView.tsx` (the Stats tab, `?tab=stats&year=`), the review page, the show review's Top 5 section, the list page, the profile's Five Favorites

**Interfaces:**
- `ShareButton({ card: CardRef })` opens `ShareSheet`:
  - `Share` uses the Web Share API with the PNG file where `navigator.canShare({ files })` allows it;
  - otherwise `Download image` saves it;
  - `Copy link` copies the page address (not the image address).

  Each one sends `share_card_created`.
- `/wrapped/[year]` is signed in only: like `home/page.tsx`, it calls `redirect("/sign-in")` when there is no viewer. It shows `WrappedPlayer` with `wrappedSlides(getWrapped(...))`. A `not_ready` or `no_logs` year goes to `/u/{me}?tab=stats`. Each slide's share uses `cardUrl({ kind: "wrapped", year, slide })`.

- [ ] **Step 1: Write the failing e2e tests** (`stats-share.spec.ts`):
  - The Stats tab on your own profile shows `Films`, `Watched` and `How you rate`.
  - On someone else's public profile it shows `How {first name} rates`.
  - On a private profile, to a non-follower, it shows the existing private state.
  - The year picker changes the numbers.
  - With a staff account and the Wrapped entry card shown, play through all slides and see `Share your Wrapped`.
  - A normal account before 1 December sees no entry card. Use a seeded past year to test the open state.
  - On a review page, `Share` opens the sheet with a preview image that loads. Switching to `Square` changes the preview address, and `Copy link` puts the page address on the clipboard.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/web e2e stats-share`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the e2e tests and the whole web suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): stats tab, wrapped and share buttons`.

### Task 8: Mobile screens

**Files:**
- Create: `apps/mobile/components/StatsTab.tsx`, `apps/mobile/app/wrapped/[year].tsx`, `apps/mobile/components/ShareButton.tsx`, `apps/mobile/.maestro/stats_and_share.yaml`
- Modify: `apps/mobile/components/ProfileView.tsx` (the Stats tab), the review screen, the Top 5 screen, the list screen, the profile's Five Favorites, and `app.config` / `.env.example` (`EXPO_PUBLIC_SITE_URL`)

**Interfaces:**
- `ShareButton({ card: CardRef })` opens `ShareSheet`. `Share`:
  1. downloads `cardUrl(card, shape)` with `Authorization: Bearer {access token}` into the cache folder (`expo-file-system` `File.downloadFileAsync`);
  2. calls `Sharing.shareAsync(uri, { mimeType: "image/png" })`;
  3. deletes the file afterwards.

  `Copy link` uses `expo-clipboard`, which needs adding if it isn't installed. There's no `Download image` button on phones, since the system share sheet has "Save image".
- The Wrapped screen is full-screen and uses `WrappedPlayer`. Hardware Back closes it.

- [ ] **Step 1: Write the failing Maestro flow** `stats_and_share.yaml`:
  1. sign in as the seeded user, open Profile, then the Stats tab, and see `Films`;
  2. open a seeded review, tap `Share`, and see `Story` and `Square`;
  3. tap `Square`, then close the sheet without sharing. The CI phone has no real share targets, so the flow never taps `Share` itself, and never presses Back unless the sheet is on screen (use `runFlow` with `when: visible`).
- [ ] **Step 2:** It runs in CI only (`mobile-e2e`). Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `pnpm --filter @screenbuff/mobile typecheck` and its tests pass, and `expo export --platform android` bundles. The flow is confirmed by the PR's `mobile-e2e` run.
- [ ] **Step 5: Commit** `feat(mobile): stats tab, wrapped and share buttons`.

### Task 9: Runbook, checklist and analytics

**Files:**
- Modify: `docs/runbook.md`, `docs/analytics/tracking-plan.md`, `CLAUDE.md`

- [ ] **Step 1:** Add a runbook section, "Stats, Wrapped and sharing (piece 7)":
  - how hours are counted (decision 1, in plain words);
  - how to preview Wrapped early as staff;
  - what to check each 1 December: open your own Wrapped, and share one slide to your phone;
  - how to look at any card in a browser: paste the `/card/...` address.
- [ ] **Step 2:** Add these to the going-live checklist, once the domain is connected:
  1. set `SITE_URL` to `https://screenbuff.app` and `SITE_INDEXING` to `true` in Vercel, with the same `EXPO_PUBLIC_SITE_URL` for the app build;
  2. redeploy;
  3. open `/robots.txt` and `/sitemap.xml` to check them;
  4. add the site to Google Search Console and submit the sitemap. Tyler does this, signed in with their own Google account.

  Also add the 4 analytics events to the tracking plan.
- [ ] **Step 3:** Update `CLAUDE.md` Status: piece 7 built.
- [ ] **Step 4:** `pnpm format:check` passes.
- [ ] **Step 5: Commit** `docs: stats, wrapped and sharing runbook, going-live items and analytics events`.

## Shipping

Two pull requests, like pieces 4 and 5:
1. **Backend** (Tasks 1–3). Merge, then wait for `deploy-db` to go green. The new web code from PR 2 calls the new functions, so the database has to be ready first.
2. **Screens and cards** (Tasks 4–9). After it goes live:
   - open your own Stats tab on the live site;
   - share a review card to your phone;
   - paste a public review link into a message to check its preview.
