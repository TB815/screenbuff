# Where to watch (piece 8): short design

*Approved by Tyler on 2026-12-16. Replaces piece 8 of the main spec
(`docs/superpowers/specs/2026-11-10-marquee-design.md`) for launch.*

## Intent

People pick their streaming services at sign-up. Every movie and TV page should answer "can I
watch this tonight?" at a glance, and the watchlist should narrow to what's watchable now.

## Decisions (Tyler, 2026-12-14)

- **Labels, not buttons.** No "Watch on Netflix" buttons that open streaming apps (saves the
  Streaming Availability API, $59/mo). Labels come from TMDB's free, JustWatch-sourced data, with
  the JustWatch credit TMDB requires.
- **No showtimes at launch.** "Playing near you" and ticket links become an idea for the supporter
  feature board (piece 9), built when there is demand and money for it.
- **Box office** stays as it is: budget and total gross already show in the Details tab (web and
  phone), hidden when TMDB doesn't know them. Weekend charts are not at launch.

## What gets built

1. **"Where to watch" on every movie and TV page** (website and phone), near the top:
   your own services first ("On Netflix · one of your services"), then other streaming services,
   then rent or buy, or "Not streaming right now." JustWatch credit underneath. Signed-out
   visitors see the plain list.
2. **Fresh data on first visit.** Where-to-watch data is fetched together with a title's other
   details when its page is opened (one extra part of the same TMDB request), so it is there on
   the first visit, and refreshes whenever the title's details refresh. Titles on anyone's
   watchlist also join the nightly where-to-watch refresh, so imported watchlists work too.
3. **"My streaming services" in Settings** (website and phone): a link to the existing services
   screen, which already handles someone coming back to change their services.
4. **"On my services" filter on your own watchlist** (website and phone). Someone with no
   services picked is pointed to the services screen instead.

## Approaches considered

1. **Store availability with the title's details (chosen).** Free, uses data we already fetch, one
   place (`title_availability`) shared with recommendations.
2. Fetch where-to-watch live from TMDB on every page view. Not chosen: slower pages, more TMDB
   calls, and the watchlist filter couldn't use it.
3. A paid deep-link provider (Streaming Availability API). Not chosen (Tyler: labels are enough).

## Left out (Claude's call)

- An "only on my services" filter on Picked for you: picks already favor your services; it can go
  on the feature board.
- US only, as everywhere; rows keep their country code for later.

## Constraints

- No new costs. JustWatch must be credited wherever the labels show.
- Migrations backward-compatible; CI builds the web app with no settings.
- `packages/ui` must not import `packages/db`.
