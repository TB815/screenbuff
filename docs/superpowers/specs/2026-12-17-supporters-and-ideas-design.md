# Supporter tier and feature board (piece 9): design

*Approved by Tyler on 2026-12-17. Replaces the "Money" and "Community feature board" parts of the
main spec (`docs/superpowers/specs/2026-11-10-marquee-design.md`) for launch.*

## Intent

The app stays free with no ads. An optional supporter membership is how it pays its way, and the
feature board is how the community steers what gets built (and how paid-tier ideas are tested
before anyone builds them).

## Decisions (Tyler, 2026-12-17)

- **Feature board: everyone** signed in can suggest ideas and vote; anyone can read it.
  Supporters get their badge next to their name there, as everywhere.
- **Supporter perks at launch:** the supporter badge, extra stats, and early access to new
  features. Profile themes are not at launch. Everything else (logging, reviews, lists,
  import/export, recommendations, where to watch) stays free.
- **Payment on the website only (Stripe).** The phone app's "Become a supporter" opens the web
  page; the badge and perks follow the account into the app. No Apple/Google in-app purchase.
- **Built now, switched off.** Everything is built and tested with Stripe's test mode. The
  "Become a supporter" button stays hidden until Tyler turns sales on, after the business
  discussion settles the price, the company and the TMDB plan.

## What people see

### Feature board ("Ideas"), website `/ideas` and the phone

```
Ideas for Screenbuff                [Suggest an idea]
Top · New · Planned · Shipped
▲ 42  Showtimes near me              Planned
      @movie_fan  ♥ Supporter
▲ 17  A light mode
```

- Each idea: title (up to 80 characters), short description (up to 1,000), author, vote count,
  status. One vote per person per idea; tap again to take it back.
- Sorts/filters: Top (most votes), New, Planned (planned + in progress), Shipped.
- Statuses, set only by staff: Under review (default), Planned, In progress, Shipped, Declined.
- Staff can also merge a duplicate into another idea (its votes move over, without double
  counting) and remove an idea (with Undo).
- Safety: the usual rules apply. Limited or suspended accounts can't post; brand-new accounts
  can't include links; a daily limit on new ideas; ideas from people you blocked (or who blocked
  you) are hidden; ideas can be reported and appear in the moderation queue like reviews and
  comments.
- "Showtimes near me" is added as the first idea (from "Screenbuff"), so people can vote on it.

### Supporter page, website `/supporter` (the phone opens it in the browser)

- What supporters get, in plain words, and a "no ads, ever" promise.
- When sales are off: "Supporter memberships open soon." and no button.
- When sales are on: monthly and yearly options with their prices, and "Become a supporter",
  which goes to Stripe's checkout. Supporters see "Manage membership" (Stripe's billing page:
  change card, switch plan, cancel) instead.

### The perks

- **Badge:** the existing "Supporter" badge (heart) next to the name on profiles, reviews,
  comments and the feature board.
- **More stats:** under the free Stats on your own profile (supporters only): favorite decades,
  countries and languages, rewatches (count and most-rewatched titles), films and shows per year,
  your average rating against everyone's average for the same titles, and your busiest day of the
  week. (Hours watched and the rating spread are already free.) Others never see your extra stats.
- **Early access:** a Settings switch, "Try new features early", for supporters. New features can
  later be marked "supporters first". Nothing is marked at launch.

### Staff

The Moderation area shows the number of supporters and the number of ideas waiting in "Under
review". Totals only.

## How it works (Claude's calls)

- Stripe through its web API from one new Edge Function, `billing`: start checkout, open the
  billing page, and receive Stripe's webhooks (signature checked). The webhook keeps a private
  subscription record and a public "is a supporter" flag on the profile up to date.
- Prices live in Stripe; the two Stripe price ids and the sales switch are secrets/settings, so
  changing the price never needs a code change beyond the displayed amount in one config file.
- Secrets (Stripe key, webhook secret, price ids) live in GitHub like the others and are copied to
  Supabase by `deploy-db`. Nothing secret is in the apps.

## Approaches considered

1. **Website-only Stripe (chosen).** One payment system, testable now, no app-store cut today.
   Risk: Apple's appeal (heard 2027-01-11) could later require hiding the link in the iPhone app;
   website payments keep working either way.
2. Website plus app-store purchases (RevenueCat). Works whatever the courts decide; twice the
   work, store fees, and untestable until the Apple developer account exists.
3. Website only with no mention in the phone app. Safest with Apple, but far fewer people would
   find the supporter tier.

## Not at launch

Comments on ideas, showing who voted, gift memberships, profile themes, notifications when an
idea's status changes, price changes from inside the app.

## Constraints

- No real money moves until Tyler turns sales on; tests use Stripe test mode and fakes.
- `packages/ui` must not import `packages/db`; migrations backward-compatible; CI builds the web
  app with no settings.
- The repo is public: no prices, revenue figures or strategy in docs (they live in Tyler's private
  notes). The displayed price comes from a config value set when sales are turned on.
