# Recommendations (piece 6): design

*Agreed with Tyler on 2026-12-12. Builds on §6 of the main spec
(`docs/superpowers/specs/2026-11-10-marquee-design.md`) and replaces its "Python on Modal" layer
for launch (see Approaches).*

## 1. Intent and the why

Recommendations are Screenbuff's flagship feature. Tyler's test for success, in his words: the app
suggests a title the person **hasn't seen**, they **watch it**, and they **like it**, so they
conclude the app understands their taste. His example: someone who loves *Breaking Bad* is
suggested *Ozark*, watches it and loves it.

So a pick only counts when it is watched and enjoyed. A pick that just sounds plausible doesn't
count. Everything below serves that: picks people haven't seen, picks they can actually watch
tonight, and a reason on every pick that shows *why* the app chose it.

## 2. Goals, non-goals, anti-goals

**Goals**

- Good personal picks on day one, with zero other users, from the person's own ratings, Top 5s,
  Five Favorites and imported history.
- Two kinds of pick: **safe** (close cousins of what you love) and **bold** (the same feeling
  from a less obvious place).
- Every pick has an honest, specific reason.
- Measure the win: a pick that is logged within 60 days and rated 3.5 stars or higher.
- Website and phone app both get it (the main spec's full-parity rule).

**Non-goals (for this piece)**

- "People who loved what you loved", learned from everyone's ratings (Approach 3). It is the
  planned successor once the app has real usage, not part of this build.
- AI-written reasons (Approach 2). They may be tried later as an experiment, judged by the win rate.
- Natural-language "ask for a recommendation" (main spec: not at launch).
- Showtimes and box office (still piece 8).
- Push notifications or emails about picks.

**Anti-goals (failure even if it works)**

- Suggesting something the person has already seen or logged. This is the fastest way to look
  like the app doesn't know them.
- Picks with no honest reason, or reasons that state something untrue.
- Anyone else being able to see someone's picks.
- Home becoming cluttered or slow because of recommendations.
- A data bill that grows with users before there is revenue.

## 3. What people see

### Home: "Picked for you"

One row at the top of Home on the website and the phone app, above "Your recent logs" and friends'
activity.

```
 Home
 ┌───────────────────────────────┐
 │ Good evening, Tyler           │
 │ Picked for you                │
 │ [Ozark][Narcos][Better C…][▢] │
 │ Because you loved Breaking Bad│
 │ Want something bolder?  ›     │
 │                               │
 │ Your recent logs              │
 │ Friends' activity             │
 └───────────────────────────────┘
```

- Each card: poster, title, year, a one-line **reason**, and a **where-to-watch label** ("On
  Netflix", "Rent on Apple TV", "Not streaming").
- Each card offers **Not interested** and **Already seen**. Either one removes the card at once
  and fills its place with the next pick.
- Tapping a card opens the title page.
- Under the row is an obvious link: **"Want something bolder?"** (Tyler's wording).

### The bolder page: "Something different"

The link opens its own page (website `/for-you`, phone screen `for-you`) showing the bold picks,
with the same card parts and the same two buttons. Reasons on this page name the shared feeling
and the difference, for example "Same slow-burn dread as *Breaking Bad*, in a different world".

### Title pages: "More like this"

Every movie and show page gets a "More like this" row of similar titles. It works for people who
aren't signed in, which helps visitors from search engines find their way into the app. For a
signed-in viewer it leaves out titles they have logged or marked "Already seen". It is the same
for everyone else, with no personal reasons. *(Claude's call:)* a title with no fingerprint yet
shows no row; it is queued and fingerprinted in the next nightly run. Opening a page never calls
OpenAI, so anonymous traffic can't run up a bill.

### Not enough to go on

When someone has too little activity for personal picks (for example, they skipped favorites at
sign-up), the Home row is titled **"Popular right now"** and shows popular titles from the pool,
favoring their streaming services. It carries a short line explaining that rating a few titles
makes it personal. The bold link is hidden until there are personal picks.

*(Claude's call: in the conversation this was called "Popular with people who just joined"; at
launch there are no such people to count, so it uses general popularity.)*

## 4. How picks behave

- **Picks change once a day.** A card the person tapped stays for 3 more days, so a pick they
  meant to watch doesn't vanish overnight.
- **Mix of movies and shows** follows what the person logs most. Someone who logs mostly TV gets
  mostly TV.
- **Streaming: favor, don't require (Tyler's decision).** Titles on the person's own services get
  a boost, but an exceptional match that isn't on them can still appear, labeled ("Rent on Apple
  TV", "Not streaming").
- **Never suggested:**
  - anything the person has logged or marked "Already seen";
  - unreleased titles;
  - adult titles;
  - a later season of a show they've logged;
  - anything marked "Not interested", ever again.
- **Watchlist titles** are not shown as discoveries in either row. They may appear later with
  their own label ("From your watchlist, on Netflix"); that is not part of this build.
- **Undo:** a Settings screen, "Hidden from picks", lists everything marked "Not interested" or
  "Already seen", each with **Undo**, so a mis-tap isn't permanent. *(Claude's call.)* These marks
  are included in the data download and deleted with the account, like the rest of a person's data.
- **"Already seen"** only records that the person has seen it, for picks. It does not create a
  diary log, count in stats or appear in anyone's feed.
- **Private.** Picks are built only from the person's own activity and shown only to them. This
  applies to private and public accounts alike.
- **After an import**, picks are rebuilt soon after the import finishes, not at the next nightly
  run, so someone who imports their Letterboxd history sees personal picks right away.

## 5. How it works (Approach 1)

### Fingerprints

- Each movie and show in the **candidate pool** (below) gets a fingerprint. OpenAI's
  `text-embedding-3-small` turns a short description built from that title's data into a list of
  numbers. The description covers overview, tagline, genres, TMDB keywords, main cast, director or
  creator, decade, and original language and country.
- Fingerprints are stored in the existing Supabase database using its `vector` (pgvector)
  extension, in a separate table from `titles`. *(Claude's call:)* they are stored shortened
  (512 numbers, half precision, about 1 KB each), so the pool, its index, availability and saved
  picks fit comfortably in the Supabase free plan the live project is on. No plan upgrade is part
  of this piece.
- A title is fingerprinted again only when the data that goes into its description changes.
- The OpenAI key is a server-side secret, like the TMDB key. It is never in the website or the
  phone app, and only server code ever calls OpenAI.

### The person's taste fingerprint

A weighted blend of the fingerprints of what they love:

- **Pulls toward:** Five Favorites and shows the person has picked Top 5 episodes for
  (strongest), ratings of 4 stars or more, and the like heart on their own logs. Recent activity counts more than old.
- **Pushes away:** ratings of 2 stars or less.

Imported ratings count the same as ratings made in the app (main spec §11).

### The candidate pool

The catalog today only holds titles someone has searched for or opened, plus the nightly Home
lists, which isn't enough to recommend from. This piece adds a **candidate pool**: a set of
well-known movies and shows downloaded from TMDB's lists, with the extra data picks need. That
data is keywords, and US where-to-watch (which services stream it, rent it or sell it). The
pool grows nightly as new titles come out. Any title a user has logged or favorited is also given
a fingerprint, so it can serve as a reason even if it isn't in the pool.

### Choosing picks (nightly, per active person)

- **Safe row:** the pool titles closest to the person's taste. Each pick's **reason** names the
  loved title it is most similar to ("Because you loved *Breaking Bad*"). No single loved title
  supplies more than a few picks, so the row isn't 10 copies of one show.
- **Bold row:** strong matches that differ from the loved title they match in a clear way:
  genre, decade, country or language, or movie versus show. The reason names a shared feeling,
  taken from TMDB keywords the two titles share, plus the difference ("Same slow-burn dread as
  *Breaking Bad*, in a different world").
- *(Claude's call:)* TMDB keywords are mostly plot words ("drug cartel"), not feelings, so bold
  reasons use a hand-made list that maps common keywords to feeling phrases ("slow-burn",
  "dread", "found family"). Claude writes the list; Tyler can review the wording. When two
  titles share no mapped feeling, the reason names only the honest difference, for example
  "Like *Breaking Bad*, but a 1990s film from South Korea".
- **Honest reasons only.** A pick with no loved title close enough to name as a reason is
  dropped.
- **Streaming boost:** being on one of the person's services raises a title's score, but
  doesn't decide it.
- Picks are saved per person, so Home loads them instantly rather than computing them while the
  person waits.
- "Active person" means signed in within the last 30 days. Others get picks built the next time
  they open Home.

### Where to watch

This part of piece 8 moves into this piece, because picks need it. US streaming availability comes
from TMDB's watch-provider data, which is sourced from JustWatch. It is used only for titles in
the pool, and refreshed regularly. The data keeps its country code so other countries can be added
later. JustWatch is credited wherever it is shown, alongside the existing TMDB credit.

### Measuring the win

- The app records which picks were shown (and in which row), which were tapped, and the "Not
  interested" and "Already seen" presses.
- A pick is a **win** when the person logs it within 60 days of it first being shown, rated 3.5
  stars or higher.
- The win rate is tracked separately for the safe row and the bold row. The bold row is expected
  to miss more often.
- Analytics events follow the existing rules in `docs/analytics/tracking-plan.md`: title ids are
  fine; never a username.
- **Where Tyler sees it (Tyler's decision):** a **Recommendations** panel in the Moderation area,
  on the website (`/admin`) and the phone (Settings, Moderation), visible only to staff. It shows,
  for the safe row and the bold row separately, the win rate over the last 30 and 90 days, and how
  many picks were shown, tapped, marked "Not interested" and marked "Already seen". It shows
  totals only, never individual people or their picks. Because the 60-day window needs time,
  recent picks are shown as "still open" rather than counted as misses.
- Every saved pick records which method chose it, so Approach 3 (and any Approach 2 experiment)
  can later be compared with this one on the same win rate.

## 6. Constraints

- **New account needed: OpenAI** (Tyler creates it; Claude never signs in for him). The key goes
  in the same secret stores as the TMDB key.
- **Cost:** the first full fingerprinting is a few dollars once; ongoing costs a few dollars a
  month. No per-user AI cost.
- **TMDB:** the free key is allowed while the app earns no revenue (TMDB staff, Sept 2026); the
  commercial plan is needed once the supporter tier launches. JustWatch data needs credit to
  JustWatch.
- **US-only at launch**, but availability rows carry a country code.
- **Existing rules:** `packages/ui` must not import `packages/db`. One privacy rule lives in the
  database. Migrations must be backward-compatible: the old website runs against the new database
  for a few minutes. CI builds the web app with no settings, so nothing that runs at build time
  may require the OpenAI key or the database.
- **Accessibility:** cards and buttons have proper screen-reader labels, and the row works with
  bigger text and with a keyboard only (main spec).
- **Speed:** Home must not get slower. Picks are read from saved rows, never computed while the
  page loads.

## 7. Approaches considered

1. **Fingerprints in our own database** *(chosen)*. OpenAI turns each title into a fingerprint,
   stored in the existing Supabase database. A nightly job picks each person's rows, and reasons
   come from templates using real data. It works on day one with no other users, costs almost
   nothing, and needs only an OpenAI account. Weakness: reasons are a bit formulaic, and it knows
   titles but not what people with similar taste loved.
2. **Approach 1 plus AI-written reasons.** Claude writes a more human reason for each pick. Not
   chosen for now: cost grows with every active user, it adds a risk of untrue claims, and it
   needs the Anthropic account. Can be tried later on a slice of users, kept only if the win rate
   improves.
3. **A separate recommendation engine** (the main spec's original plan: Python on Modal, retrained
   nightly on everyone's ratings). **Tyler's decision: this is the successor to Approach 1 once
   people are joining and the app takes off.** Not chosen for launch, because with no users it has
   nothing to learn from. This piece's measurement (per-method win rate) is what will show when
   it's ready to take over.

Also considered and not used: TMDB's own "recommendations" and "similar titles" lists. They are
the same for everyone, lean toward popular titles, and can't give a personal reason.

## 8. Left to the builder

- Exact pool size and which TMDB lists fill it, and how often availability refreshes.
- The exact description text sent for fingerprinting, the fingerprint size, and the search index.
- Weights in the taste blend, the safe/bold scoring, the size of the streaming boost, how many
  picks per anchor, how many cards per row, and the "too little activity" threshold.
- How the nightly job is split up so it fits within Supabase's time limits.
- Table and function names, and how the "Already seen" mark is stored.
- How picks are rebuilt after an import, and for someone returning after 30 days.
