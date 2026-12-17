# Screenbuff — Movie & TV Social Logging App (Design)

> **Name:** Screenbuff (chosen 2026-11-19, replacing the working name "Marquee"). See the private naming notes (`G:\Screenbuff-private\naming.md`, outside the repo). Still keep the name in one config/constant so it's cheap to change if the trademark attorney's search turns something up.
>
> **Date:** 2026-11-10 · **Owner:** Tyler Brown · **Status:** Draft for approval

---

## 1. Intent and the why

**What it is:** a social app where film and TV buffs log, rate, review, and share **both movies and TV shows** in one place.

**Why now:** In November 2026 the New York Times Company entered exclusive talks to buy Letterboxd for about $330M, more than 20x its projected ~$15M 2026 earnings. A24, Netflix, Sony, Skydance, TPG, and Alexis Ohanian were also reportedly interested. Two takeaways:

1. **This category is valuable to buyers.** Tyler's goal is a long bet to build a large, loyal audience and **eventually sell the company**. Early revenue is secondary.
2. **Some Letterboxd users are uneasy.** The common reaction is "resigned relief," but users fear ads, data collection, price increases, a forced NYT account, and losing the independent vibe. A vocal minority says it will leave. **This is a window, not a mass exodus.** The product has to be ready to catch people when the NYT makes an unpopular change.

**The hook:** Letterboxd is movies-only, and TV support is its most-requested missing feature. Screenbuff is the one home for both. Its signature TV feature is **whole-show reviews with a ranked Top 5 episodes**, which adds up into **fan-ranked best-episode lists** for every show.

**Tyler's own pain (the UX north star):** Tyler tried Letterboxd and bounced off because it was "a lot at first." What he wanted was simple: **find a movie, rate it in my own words, see how other people rated it.** Screenbuff's first-run experience puts those three things front and center. The depth is all there at launch but reveals itself progressively.

**Who it's for first:** film buffs, especially Letterboxd users who want TV in the same place or are uneasy about the NYT deal.

**Competition note:** Serializd ("Letterboxd for TV") and Trakt (tracking both) exist. Neither has become *the* home for film buffs. Screenbuff wins on polish, the Top 5 episodes mechanic, and a frictionless switch from Letterboxd.

## 2. Goals, non-goals, anti-goals

### Goals
- **A full-featured launch.** Tyler explicitly does **not** want a thin V1 that's bare because nobody's using it yet. Everything in §4 ships on day one.
- Make it cost nothing to switch from Letterboxd (one-tap import).
- Make the first five minutes feel simple even though the app is deep.
- Build a product that markets itself (share cards, Google-indexed pages), because Tyler has no existing audience and won't appear on camera.
- Grow toward an acquisition: user count, engagement, and a loyal community are what count.

### Non-goals (for launch)
- **User-facing AI chat or "ask for a recommendation."** Parked as a possible **paid-tier** feature, built only if users request it via the feature board.
- Ads. None at launch.
- Daily/weekend box office charts (launch shows budget and total gross; weekend charts come after the data cost is confirmed — see §5).
- Outside/paid moderators (Tyler moderates at launch; see §7).

### Anti-goals (failure even if it "works")
- **Overwhelming new users** the way Letterboxd overwhelmed Tyler.
- **Bad actors ruining others' experience.** Harassment, spam, spoilers, and review bombing must be kept in check from day one.
- **Feeling like a Letterboxd clone.** Example: profile favorites are **Five Favorites**, not four, specifically to avoid confusion with Letterboxd's "Four Favorites."
- **Locking users in.** Full data export is always available.
- **AI in the foreground at launch.** AI works in the background (recommendations, moderation, spoiler detection); users don't chat with it.

## 3. Constraints

- **Tyler has no coding experience** and relies entirely on Claude to build and maintain it. Favor boring, well-documented, managed services; fewer moving parts; strong automated tests; safe deploys.
- **Solo founder, between jobs.** Keep fixed monthly costs low (target ~$50–150/mo pre-traction, excluding data-license costs still to be quoted).
- **No existing audience, no on-camera presence.** Distribution must come from the product, creators, SEO, and faceless content.
- **Tyler is the only moderator at launch**, so moderation tools must be fast for one person, phone-friendly, and AI-presorted.
- **Data licensing:** TMDB requires a paid commercial license. Box office (The Numbers) and showtimes (MovieGlu / International Showtimes) are paid. Get quotes before committing.
- **App Store rules for user-generated content** (Apple guideline 1.2): filtering, reporting, blocking, and published contact info are required.

## 4. Launch feature list (all ship day one)

### Logging & reviewing
- Log a movie or show: date watched, rating (half-stars, 0.5–5), written review, rewatch flag, like.
- **TV — whole-show review + ranked Top 5 episodes.** Each of the 5 can carry an optional short note. Shown on the review as a highlight reel.
- **Community "Best Episodes" ranking** per show, aggregated from everyone's Top 5s.
- Optional season-level reviews and episode check-off for those who want them (kept in the background, never required).
- **Spoiler tags** (blurred until tapped), plus AI auto-detection of untagged spoilers (§7).
- **Five Favorites:** five favorite movies and five favorite shows on every profile.
- Diary: calendar of everything watched, rewatches tracked.

### Discovery
- Fast, typo-tolerant search across movies, shows, people, users, lists.
- **Title pages:** poster, trailer, synopsis, cast & crew, community rating + distribution, popular reviews, fan-ranked best episodes (TV), **where to stream** (labels only), box office (budget + total gross). *Update 2026-12-14 (Tyler): "playing near you" (showtimes + ticket links) is not at launch; it is a feature-board idea for later. See `docs/superpowers/specs/2026-12-16-where-to-watch-design.md`.*
- **Person pages** (actors, directors, writers): full filmography, "you've seen X of Y," filter to unseen.
- Trending this week, new releases, coming soon.
- **Personalized recommendations: a flagship feature** (§6).

### Lists & watchlist
- Watchlist (movies and shows), filterable by "streaming on my services."
- Custom lists, ranked or unranked, with per-entry notes.
- Collaborative lists with friends.

### Social
- Follow users; activity feed of friends' logs, reviews, Top 5s, lists.
- Like and comment on reviews and lists; **@mentions** in replies.
- Customizable notifications for friend activity (per-type toggles).
- Public profiles with a shareable web URL.

### Stats & sharing
- Personal stats: hours watched, top genres/actors/directors, rating distribution, movies vs. TV split.
- **Year-in-review "Wrapped,"** built to be shared.
- One-tap **share cards** (review, Top 5, list, Five Favorites), sized for Instagram/TikTok stories, branded with the app name.

### Community feature board
- Users **suggest features and upvote** others' suggestions. Most-voted rise to the top; Tyler can mark items planned / in progress / shipped.
- This is how paid-tier ideas (e.g., AI "ask for a recommendation") get validated before being built.

### Switching & accounts
- **One-tap import** from Letterboxd (its CSV/zip export), plus Serializd, Trakt, and IMDb ratings.
- Full data export anytime.
- Sign in with Apple, Google, or email.
- Streaming-services picker at signup (powers where-to-watch filters).

### First-time experience (Tyler's original complaint)
- Signup asks 3 things: pick a few favorites, choose streaming services, optional import.
- Lands on the simple loop: **find → rate in your own words → see what others think.**
- Deeper features introduce themselves the first time they're relevant, never all at once.

### Money
- Free, **no ads**.
- Optional **supporter tier** (~$3–5/mo): advanced stats, profile themes, supporter badge, early access to features. Future AI features would live here if users ask for them.
- Ticket affiliate links on showtimes (Fandango / theater programs): post-launch, with showtimes.

### Behind the scenes
- Moderation system (§7), block/mute, accessibility (screen readers, dynamic text), dark mode.
- **Founding Member badge** for early users who join around launch (Claude's call: e.g., the first several thousand signups or the first month).

## 5. Tech stack (Claude's calls, approved by Tyler)

Tyler asked whether a shared codebase means all platforms update together. **They don't.** The web deploys independently (Vercel, instant rollback); the apps release independently (App Store / Play review, or Expo over-the-air updates for JS-only fixes). A shared-code change reaches each platform only on that platform's next release. Safety comes from automated tests, staged app rollouts, and instant web rollback.

| Area | Choice |
|---|---|
| Language | TypeScript everywhere (Python only for the recommendation model) |
| Mobile | React Native + Expo (Expo Router), iOS + Android at launch |
| Web | Next.js (SSR for SEO-indexable title, review, list, profile, best-episodes pages) |
| Shared UI | Tamagui (or NativeWind; builder's call) |
| Repo | Turborepo monorepo: `apps/mobile`, `apps/web`, shared `packages/*` |
| DB / auth / storage | Supabase (Postgres, Row Level Security, Auth with Apple/Google/email, Storage) |
| Search | Postgres full-text + trigram at launch → Typesense when scale demands |
| Background jobs | Supabase cron + Edge Functions (TMDB sync, Top 5 aggregation, imports) |
| Caching | Upstash Redis |
| Vector search | pgvector (in Supabase) for title "taste fingerprints" |
| Rec model service | Python on Modal, retrained nightly |
| Catalog data | TMDB (commercial license) — titles, posters, cast/crew, seasons/episodes, budget/gross, streaming availability (JustWatch-sourced) |
| Box office | Budget + gross from TMDB at launch; The Numbers license for weekend charts later, after quote |
| Showtimes | Not at launch (2026-12-14). If added later: API Cinéma (~€49/mo) or International Showtimes; see the private pricing notes |
| Hosting | Vercel (web) |
| App builds | Expo EAS (build + submit), EAS Update for OTA fixes |
| Subscriptions | RevenueCat (in-app) + Stripe (web) |
| Push | Expo Notifications |
| Email | Resend |
| Analytics | PostHog (already connected) |
| Errors | Sentry |
| Bot protection | Cloudflare Turnstile |
| Moderation AI | OpenAI Moderation API (fast, free first pass) + Claude (gray areas, spoiler detection) |
| Image safety | Hash-matching for illegal imagery (e.g., PhotoDNA / Cloudflare CSAM scanning) |
| Tests | Vitest (logic), Playwright (web), Maestro (mobile) |
| CI | GitHub Actions + EAS |

**Fixed platform costs:** Apple Developer $99/yr, Google Play $25 one-time.

## 6. Personalized recommendations (flagship)

Layered so it's good on day one with no community data and gets better as usage grows:

1. **Content "taste fingerprints" (day one).** Embed every title from plot, genres, keywords/themes, mood, cast/crew, and era; store in pgvector. A user's profile vector comes from what they rated highly, their Top 5s, and their Five Favorites. Works with zero other users.
2. **Imports seed history (day one).** An imported Letterboxd history gives instant, rich recommendations.
3. **Collaborative filtering (as users grow).** Nightly-trained model on ratings, likes, Top 5s, watchlists ("people who loved what you loved…"). Blend with layer 1, weighting collaborative signals more as data grows.
4. **Explanations + feedback.** Every rec shows a reason ("Because you ranked *Ozymandias* in your Top 5"). "Not interested" / "Already seen" adjust immediately.
5. **Filters.** "On my streaming services," movies vs. TV, runtime.

**Not at launch:** natural-language AI "ask for a recommendation." Possible future paid-tier feature, gated on feature-board demand.

## 7. Moderation (must be strong from day one)

**Goal:** nobody gets to ruin anyone else's experience.

1. **Prevention:** Turnstile at signup, rate limits, **trust levels** (new accounts can't post links or comment heavily until they've used the app normally for a while).
2. **AI pre-screening:** reviews, comments, bios, list titles, usernames, and images are screened before they go public. The fast pass catches obvious harassment, hate, spam, and explicit content; Claude handles gray areas. **Untagged spoilers are auto-detected and blurred.**
3. **User controls:** block, mute, muted words, "only people I follow can comment," hide replies on your own content.
4. **Reports → priority queue → action:** severity-ranked, AI-presorted so Tyler only sees what needs a human. Strike system: warning → limits → suspension → ban. **Review-bombing detection** flags abnormal rating spikes on a title and holds them out of its score pending review.
5. **Legal:** illegal-image hash matching, DMCA/copyright takedown process with a designated agent, Apple's UGC requirements (report, block, filter, contact info).

**Staffing:** Tyler reviews reports at launch. The admin dashboard must be fast and **usable on a phone by one person**. Outside moderators get considered when volume or growth calls for it.

## 8. Go-to-market (no founder on camera, starting from zero audience)

*No waitlist page.* Tyler chose to put all effort into the app itself. Pre-launch reach comes from the founding creators (below), who should be recruited before launch so they're posting on day one.

1. **Faceless content from app data:** short videos/carousels (posters, rankings, text): "Fans ranked the 5 best episodes of *Severance*," "Most-logged this week." Automate generation from community data once live.
2. **Founding creators:** personally recruit 20–50 mid-sized film/TV creators (YouTube, TikTok, Letterboxd power users) with early access, verified badges, and a feature voice. They're the face.
3. **Built-in sharing loops:** share cards, Wrapped.
4. **SEO:** server-rendered public pages, especially per-show **fan-ranked best episodes**, plus reviews, lists, profiles, person pages.
5. **Reddit and forums (written, never spam):** genuinely helpful posts in r/television, r/movies, and show subreddits.
6. **Launch timing:** line up with a major series finale or awards season; keep "switch from Letterboxd in one tap" messaging ready for the moment the NYT makes an unpopular change (ads, forced NYT login, price hikes).

## 9. Success looks like

- Signups in the first weeks after launch, and how many founding creators post about it.
- Letterboxd import rate among new users.
- Weekly active loggers; logs per user per week; retention at 30/90 days.
- Share-card posts and SEO traffic as the main acquisition sources.
- Long term: an audience and engagement level that makes Screenbuff an acquisition target.

## 10. Launch decisions (Tyler)

- **Target public launch: March 2027, around the Oscars.** No waitlist page; all effort goes into the app. The timeline is aggressive for the full §4 scope; the build plan must sequence for it and flag early if it's slipping.
- **US-only at launch.** US showtimes, US streaming providers, Fandango affiliate, English only. International is a later research project. Keep data models region-aware (country codes on availability and showtimes) so expanding later doesn't mean a rewrite.
- **Data licensing budget: not set yet.** Tyler wants real prices first. **The first task in the plan is a pricing research pass**: TMDB commercial, streaming availability (JustWatch / Watchmode / Streaming Availability API), showtimes (MovieGlu / International Showtimes), and The Numbers. Tyler sets the budget from that.
- **Business entity: none yet.** Forming an LLC (or equivalent) goes at the very front of the plan, ahead of the Apple organization account (which needs a D-U-N-S number), Stripe, data licenses, and the DMCA agent. Final decision is Tyler's.

## 11. Claude's calls from the builder review

Settled by Claude, not explicitly decided by Tyler. He can override any of them.

- **Web has full feature parity** with mobile (logging, reviewing, social, import, settings). Film buffs write long reviews on computers. The moderation dashboard works on both, phone-first.
- **Imported history is added quietly.** It appears on the user's profile and diary and counts toward stats and recommendations, but does **not** go into friends' feeds or notifications. Imported reviews are marked "imported" and screened in a batched, low-priority background pass (fast moderation pass only; Claude only on items it flags).
- **AI cost gating.** Claude runs only on content the fast pass flags as borderline, and on spoiler checks for reviews of titles released in roughly the last 2 years or of currently airing shows, where spoilers matter most. AI cost is tracked as its own budget line per active user, separate from the ~$50–150/mo platform target.
- **Privacy.** Profiles are public by default. Users can switch to a **private account** (follow approval, excluded from SEO pages). Private users' ratings still count anonymously toward community aggregates (scores, Best Episodes).
- **Shows still airing.** A whole-show review is a living entry: it can be edited, and the user can mark how far they've watched ("through Season 3"). The Top 5 is attached to that review and editable. Community Best Episodes uses each user's **current** Top 5 only. Edit history is kept but not shown publicly.
- **Streaming availability is a separate license.** TMDB's watch-provider data is JustWatch-sourced and probably isn't covered by a TMDB commercial license. Get a JustWatch deal or use an alternative (Watchmode, Streaming Availability API). Pick after quotes.

## 12. Left to the builder

- Data model and schema details, API shape, component library details (Tamagui vs. NativeWind).
- Exact embedding model and recommendation algorithm choices within §6.
- Exact trust-level thresholds and rate limits.
- Choice between MovieGlu and International Showtimes, after quotes.
- Visual design and branding (pending a real name).
- Build order and milestones within the full-launch scope. Internal milestones are fine, but the **public** launch ships everything in §4.
