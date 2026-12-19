# What Screenbuff counts (tracking plan)

Screenbuff uses **PostHog** to count how people use the app: how many sign up, how many log movies and shows, and whether they come back. This page is the single list of everything it counts, in plain English.

**Where to look:** PostHog → organization **Screenbuff** → project **Screenbuff**. (Cache & Cook is a separate organization; switch with the name in the top-left corner.)

## Privacy rules (always)

- **No names, emails or IP addresses** are ever sent. People are counted by a random ID only.
- **No screen recordings, no click tracking.** Only the moments listed below are counted.
- **Never the words people type**: no search text, review text or usernames.
- **Page visits are counted by kind of page**: a visit to someone's profile is sent as `/u/[username]` and a list as `/list/[id]`, without the name, and page titles aren't sent at all.
- Deleting an account also forgets that person on their device.

## The dashboards

| Dashboard | Answers |
|---|---|
| **Launch overview** | Are people signing up, finishing setup, logging things and coming back? |
| **Growth** | Where new people come from: imports, share cards, follows, recommendations, supporters. |

Each chart has a one-line description. Charts for features that aren't built yet show zero until that piece ships, and then fill in by themselves.

## Alerts (emailed to Tyler)

| Alert | Fires when |
|---|---|
| Sign-ups dropped sharply | This week's sign-ups are 50% lower than last week's |
| Many accounts deleted | More than 10 accounts are deleted in one day |

## Everything we count

"Details" are the extra bits of information attached to a moment. All of them are simple labels, never personal information.

### Accounts (live now)

| Moment | When it's counted | Details |
|---|---|---|
| `signed_up` | Someone picks their first username, which is when they've truly joined | — |
| `signed_in` | Someone enters a correct sign-in code (or finishes Google/Apple sign-in) | `method`: `email_code`, `google`, `apple` |
| `username_claimed` | Someone picks their first username | — |
| `username_changed` | Someone changes their username in Edit profile | — |
| `profile_edited` | Someone saves a new name or bio in Edit profile | — |
| `signed_out` | Someone signs out | — |
| `account_deleted` | Someone deletes their account | — |

### First-time setup (live now)

| Moment | When it's counted | Details |
|---|---|---|
| `favorites_picked` | Finishes "pick a few favorites" | `count` |
| `services_picked` | Finishes choosing streaming services | `count` |
| `onboarding_completed` | Finishes or skips the last setup step (the optional import step) | `skipped_import`: true if they skipped it, false if they chose Import |

### Finding and logging (live now)

| Moment | When it's counted | Details |
|---|---|---|
| `title_searched` | Runs a search (never the search words) | `results`: how many |
| `title_viewed` | Opens a movie or show page | `media_type`: `movie` or `tv` |
| `title_logged` | Logs a movie or show (a new log; editing a saved one sends nothing) | `media_type`, `rated`, `reviewed`, `rewatch`, `spoiler` (all true/false; `rated` is always true for now, since a rating is required) |
| `top5_saved` | Saves their Top 5 episodes for a show | `count` (1–5) |
| `review_liked` | Likes someone's review | — |

### Lists and friends (live now)

| Moment | When it's counted | Details |
|---|---|---|
| `list_created` | Makes a list | `ranked`, `collaborative` (true/false) |
| `watchlist_added` | Adds a title to their watchlist (taking one off sends nothing) | `media_type`: `movie` or `tv` |
| `user_followed` | Taps Follow on someone, or sends a follow request to a private account (counted when the request is sent, not when it is approved) | — |
| `comment_posted` | Comments on a review or list | — |

### Bringing history over (piece 4)

| Moment | When it's counted | Details |
|---|---|---|
| `import_started` | Starts an import | `source`: `letterboxd`, `trakt`, `imdb` (Serializd shows "Coming soon" in the app, so it is not a source yet) |
| `import_completed` | An import finishes (sent once, by the screen watching it) | `source`, `items`: how many entries were added |
| `data_exported` | Downloads their data | — |

### Safety (piece 5)

| Moment | When it's counted | Details |
|---|---|---|
| `report_sent` | Reports a review, comment, list, idea or profile | `reason`, `target_kind` |
| `user_muted` | Mutes someone | — |
| `muted_word_added` | Adds a muted word (never the word) | — |
| `comment_hidden` | Hides a comment on their own review or list | — |
| `mod_action` | Staff removes, strikes or dismisses a case | `action` |
| `user_blocked` | Blocks someone | — |

### Recommendations (piece 6)

| Moment | When it's counted | Details |
|---|---|---|
| `pick_tapped` | Opens a pick from Home, "Something different" or a title page's "More like this" | `row`: `safe`, `bold`, `popular`, `more_like_this`; `media`: `movie`, `tv` |
| `pick_dismissed` | Taps "Not interested" or "Already seen" on a pick | `row`: `safe`, `bold`, `popular`; `mark`: `not_interested`, `already_seen` |
| `pick_undone` | Taps Undo in "Hidden from picks" | `mark`: `not_interested`, `already_seen` |
| `bolder_opened` | Opens "Something different" (the bold picks) | — |
| `watchlist_filtered` | Turns on "On my services" on their watchlist | — |

The older placeholder events `recommendation_opened` and `recommendation_dismissed` were never used. The four events above replace them, so ignore those two names if they show up in PostHog.

### Sharing and Wrapped (piece 7)

| Moment | When it's counted | Details |
|---|---|---|
| `stats_viewed` | Opens a profile's Stats tab | `own`: true or false |
| `wrapped_opened` | Plays their Wrapped | `year` |
| `wrapped_slide_shared` | Shares a Wrapped slide | `slide`: 1 to 5 |
| `share_card_created` | Shares, downloads or copies the link for a card | `kind`: `review`, `top5`, `list`, `favorites`, `wrapped`; `shape`: `story`, `square`; `method`: `share`, `download`, `copy_link` |

### Watching (piece 8)

| Moment | When it's counted | Details |
|---|---|---|
| `streaming_link_opened` | Taps "Watch on …" | `provider` |
| `ticket_link_opened` | Taps a showtime's ticket link | — |

### Supporters and feature board (piece 9)

| Moment | When it's counted | Details |
|---|---|---|
| `idea_suggested` | Suggests an idea on the Ideas board (never the idea's words) | — |
| `idea_voted` | Votes for an idea, or takes the vote back | `on`: true for a vote, false for taking it back |
| `supporter_page_viewed` | Opens the "Become a supporter" page | — |
| `supporter_checkout_started` | Goes to the payment page to become a supporter (paying happens on Stripe's page and isn't counted here) | `plan`: `monthly` or `yearly` |
| `supporter_portal_opened` | Opens "Manage membership" | — |

The older placeholder events `supporter_started`, `supporter_cancelled`, `feature_suggested` and `feature_upvoted` were never used. The events above replace them, so ignore those names if they show up in PostHog. The number of supporters is in the app's Moderation area.

## For whoever builds the next piece

- Names are fixed by the `AnalyticsEvent` list in `packages/analytics/src/index.ts`; the code won't compile with a name that isn't on this page.
- Add a moment here **and** in that list together, in the same change.
- Web vs. phone is recorded automatically by PostHog (the `$lib` and `$os` details), so don't add it yourself.
