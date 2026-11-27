# Lists & Social Implementation Plan (Piece 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People can keep a watchlist, make ranked or unranked lists (alone or with friends), follow each other (with approval for private accounts), see a feed of what the people they follow are watching, like and comment on reviews and lists with @mentions, and get in-app notifications they can switch on or off by type. This works on both the website and the phone app.

**Architecture:** Everything is ordinary Postgres tables protected by row-level security. Piece 2 wrote the privacy rule ("you can see someone's activity if it's yours or their account is public") in seven places. This piece replaces all of them with one SQL function, `can_see_user(owner)`, that also lets in approved followers. The feed is one SQL function that merges logs, Top 5s and lists from the people you follow, newest first. Notifications are rows written by database triggers, so no app code can forget to send one, and each trigger checks the recipient's on/off settings.

**Tech Stack:** Same as piece 2 (Supabase Postgres + RLS + pgTAP, `@screenbuff/db`, `@screenbuff/ui` on Tamagui, Next.js web, Expo mobile, Playwright, Maestro). No new services.

**Spec:** `docs/superpowers/specs/2026-11-10-marquee-design.md` (§4 Lists & watchlist, Social; §7.3 user controls, for what's deliberately left to piece 5; §11 Privacy). Visual source: `docs/design/system/components/social/{FeedItem,FollowButton,ProfileHeader}`, `components/lists/ListCard`, and `ui_kits/mobile/{HomeScreen,OtherScreens,ProfileTabs}.jsx` + `ui_kits/web/WebScreens.jsx` (Profile/Lists tabs, list detail).

**Built on piece 2:** `docs/superpowers/plans/2026-11-25-logging-core.md`. Read its Global Constraints; they still apply.

**Not in this piece (on purpose):**
- The "streaming on my services" watchlist filter. It needs streaming availability data (piece 8). The watchlist ships without that filter.
- Push notifications to phones (piece 10, launch prep). This piece builds the in-app bell and the on/off settings that push will later reuse.
- Block, mute, muted words, "only people I follow can comment", reporting, and AI screening of comments (piece 5). Comments go public unscreened until then, which is fine before launch.
- Imports (piece 4). The feed already skips imported logs (`logs.source = 'import'`), so piece 4 needs nothing extra.
- Recommendations (piece 6) and share cards (piece 7).

## Decisions Claude made (Tyler can override any of them)

1. **Following a public account is instant. Following a private account sends a request** that they approve or decline. When a private account turns public, its pending requests are approved automatically.
2. **"Friends" means two people who follow each other.** Only friends can be invited to collaborate on a list, which keeps strangers out of your lists.
3. **Watchlists and lists follow the account's privacy:** public accounts' lists are public; private accounts' lists are seen only by approved followers. A list can't be made more private than its owner.
4. **Logging a movie or show removes it from your watchlist** (you've now seen it), as Letterboxd does.
5. **The feed** shows people you follow: new logs (with or without a review), saved Top 5s, and newly created lists, newest first. It never shows imported history, and it never shows your own activity.
6. **Notifications** cover: a new follower, a follow request, an approved request, a like on your review or list, a comment on your review or list, an @mention, and a list invitation. Each type can be switched off in Settings. Nobody is ever notified about their own actions.
7. **Comments** are up to 1,000 characters. You can delete your own comments, and the owner of a review or list can delete comments on it. There's no editing (delete and re-post).
8. **Limits:** list names up to 100 characters, descriptions up to 1,000, notes per entry up to 280, and up to 500 titles per list.
9. **Making your account private** finally gets a switch, in Settings → Account. Piece 2 stored the setting but had no way to change it.

## Global Constraints

- Everything in piece 2's Global Constraints still applies: single `APP_NAME`, strict TypeScript, Windows + Linux scripts, RLS on every table, warm copy, no personal data in analytics, 44pt tap targets with accessible labels, US region, and the design system as the visual source.
- **Private accounts (spec §11):** a private account's activity (logs, reviews, Top 5s, favorites, watchlist, lists, likes, comments it wrote, follower lists) is visible only to the owner and approved followers. Private users' ratings still count anonymously in community aggregates (unchanged from piece 2).
- **One privacy rule:** every policy and security-definer function that decides "can the viewer see this person's stuff" calls `public.can_see_user(owner uuid)`. No new `is_private` checks anywhere else.
- **Security-definer functions** use `set search_path = ''`, raise errors whose message equals the code, and get `revoke ... from public` plus explicit grants. Nothing reveals whether a hidden row exists: hidden and missing look the same (`42501` or empty).
- **Analytics** (names already in `@screenbuff/analytics`, documented in `docs/analytics/tracking-plan.md` § Lists and friends): `list_created { ranked, collaborative }`, `watchlist_added { media_type }`, `user_followed`, `comment_posted`. Never list names, comment text or usernames.
- **Copy** in tests is exact as written in this plan.
- **Shared logic lives in `@screenbuff/db`** (piece 2 ruling R16): web and mobile never copy non-UI logic between them.
- **Web e2e helpers wait for hydration** before typing or clicking (`apps/web/e2e/helpers.ts`). Piece 2 found a flake there; Task 1 fixes it so new tests don't inherit it.

## Review Focus

1. **A private account's stuff through every path.** An approved follower sees it; someone with a pending request doesn't; unfollowing (or being removed as a follower) hides it again at once. This covers logs, Top 5s, favorites, watchlist, lists, comments, likes and the feed → Task 2 `private_visibility_matrix`.
2. **Feed paging with identical timestamps** (an import or a burst of logs in one transaction) must never repeat or skip an item between pages → Task 6 `feed_cursor_no_dupes_on_ties`.
3. **A collaborator removed from a list, or who stops being a friend,** can no longer edit it, even with a request crafted by hand → Task 4 `removed_collaborator_cannot_edit`.
4. **@mentions:** an unknown username, yourself, or someone who can't see the content gets no notification, and mentioning the same person twice in one comment notifies them once → Task 5 `mention_rules`.
5. **Deleting an account** removes their follows, lists, comments, likes and notifications. Titles they added to someone else's collaborative list stay, with no "added by" shown → Task 4 `account_deletion_keeps_others_lists`.

---

### Task 1: Housekeeping: e2e hydration helper, CLAUDE.md, gate paths

**Files:**
- Modify: `apps/web/e2e/helpers.ts` (`claim`, `skipSetup`, and any helper that fills or clicks right after `page.goto`/navigation)
- Modify: `CLAUDE.md` (Status: piece 2 done and live; piece 3 in progress with this plan)
- Modify: `packages/db/src/gate.ts` (add `/notifications` to `PROTECTED`), `packages/db/src/gate.test.ts`, `apps/mobile/lib/gate.ts` + `gate.test.ts` (add `/notifications`)

**Interfaces:** Produces `waitForApp(page: Page): Promise<void>` in `apps/web/e2e/helpers.ts`. It resolves once React has hydrated, meaning `document.documentElement.dataset.hydrated === "true"`. Set that attribute from a `useEffect` in `apps/web/app/providers.tsx`.

- [ ] **Step 1:** Add the gate tests: signed out on `/notifications` → `/sign-in`, on web and mobile.
- [ ] **Step 2:** Run `pnpm --filter @screenbuff/db test` and `pnpm --filter mobile test`. Expected: FAIL.
- [ ] **Step 3:** Implement the gate change and `waitForApp`. Call `waitForApp` in `claim`, `skipSetup` and every helper that types or clicks right after a navigation. Update CLAUDE.md.
- [ ] **Step 4:** Run the unit tests (PASS), then `pnpm --filter web e2e` with the **default** worker count twice in a row. Expected: 26/26 both times.
- [ ] **Step 5: Commit** `chore: wait for hydration in web e2e helpers; gate /notifications; status`

### Task 2: Follows, follow requests, and the one privacy rule

**Files:**
- Create: `supabase/migrations/20261201000000_follows.sql`
- Test: `supabase/tests/follows.test.sql`

**Interfaces:**
- Produces table `follows(follower_id uuid fk profiles cascade, followee_id uuid fk profiles cascade, status text check in ('accepted','pending'), created_at, accepted_at null, pk (follower_id, followee_id), check (follower_id <> followee_id))`. RLS select: rows where you are follower or followee, plus accepted rows where `can_see_user(followee_id)` and `can_see_user(follower_id)` (so public follower lists are public). No direct writes; changes go only through the RPCs below.
- Produces `can_see_user(p_owner uuid) returns boolean`: `stable`, `security definer`, granted to `anon, authenticated`. True when `p_owner = auth.uid()`, or the owner's profile is not private, or an `accepted` follow from `auth.uid()` to `p_owner` exists. False for a missing profile.
- Produces RPCs, all granted to `authenticated` only:
  - `follow_user(p_username text) returns text`. Returns `'accepted'` or `'pending'`. The error `user_not_found` also covers a username you're not allowed to know about. Following yourself raises `cannot_follow_self`. It's idempotent: re-following returns the current status.
  - `unfollow_user(p_username text) returns void`. Also cancels a pending request.
  - `answer_follow_request(p_username text, p_accept boolean) returns void`. Acting on a request that doesn't exist raises `request_not_found`.
  - `remove_follower(p_username text) returns void`.
  - `follow_counts(p_user uuid) returns table(followers int, following int)`. Counts accepted follows only. It returns zeros when `not can_see_user(p_user)`, so private counts stay hidden.
- Adds a trigger on `profiles` update: `is_private` changing from true to false accepts every pending request to that user.
- **Replaces every piece 2 privacy check with `can_see_user`**, using `create or replace` / drop-and-recreate policy in this migration. Don't edit old migrations. The full list:
  - policy `logs_select_visible` (logs.sql:164)
  - policy `review_likes_select_visible` (logs.sql:187); the liker part becomes `can_see_user(review_likes.user_id)`
  - the visibility check in `review_likes_before_insert()` (logs.sql:126)
  - `review_like_count()` (logs.sql:257)
  - policy `top5_picks_select_visible` (top5_favorites.sql:55)
  - policy `favorites_select_visible` (top5_favorites.sql:60)

  `title_reviews` runs as the caller, so it follows the logs policy without changes. Check for any other `is_private` reference with `grep -n is_private supabase/migrations/*.sql`; afterwards the only remaining ones should be the column itself, its update grant, `can_see_user`, and the new trigger.
- [ ] **Step 1: Write pgTAP tests**
  - `follow_public_is_instant`: A follows public B → `'accepted'`; `follow_counts(B)` = (1, 0)
  - `follow_private_is_pending`: A follows private C → `'pending'`; as A, C's log isn't selectable
  - `approve_request_grants_access`: C approves A → as A, C's log, favorites, Top 5 picks and review likes are visible; as stranger D, still not
  - `unfollow_revokes_access`: A unfollows C → C's log is hidden from A again
  - `remove_follower_revokes_access`: C removes A → hidden again
  - `private_visibility_matrix`: for each of logs, top5_picks, favorites, review_likes, and `review_like_count` (as a count): owner ✓, approved follower ✓, pending ✗, stranger ✗, anon ✗
  - `going_public_accepts_pending`: C turns public → A's pending request becomes accepted
  - `cannot_follow_self`, `user_not_found` (including a misspelled name), `request_not_found`: each raises its code
  - `follow_rpcs_need_sign_in`: anon gets `42501` on `follow_user`
  - `private_counts_hidden`: as stranger D, `follow_counts(C)` = (0, 0)
  - all of piece 2's pgTAP files still pass unchanged
- [ ] **Step 2: Run `pnpm db:reset; pnpm db:test`.** Expected: the new tests FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run `pnpm db:reset; pnpm db:test; pnpm db:types`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): follows, follow requests, one privacy rule for private accounts`

### Task 3: Watchlist

**Files:**
- Create: `supabase/migrations/20261202000000_watchlist.sql`
- Test: `supabase/tests/watchlist.test.sql`

**Interfaces:**
- Produces table `watchlist(user_id fk profiles cascade, title_id fk titles restrict, added_at timestamptz default now(), pk (user_id, title_id))`. RLS: select when `can_see_user(user_id)`; insert and delete own only. No update.
- Produces a trigger on `logs` insert: when `kind in ('movie','show')`, delete `(new.user_id, new.title_id)` from the watchlist (Decision 4). Season logs don't remove it.
- [ ] **Step 1: Write pgTAP tests**
  - `watchlist_add_remove_own`: A adds and removes a title
  - `cannot_edit_others_watchlist`: as A, an insert for B → `42501`; a delete of B's row affects 0 rows
  - `logging_removes_from_watchlist`: A watchlists the film, logs it → the row is gone. A season log of a watchlisted show leaves it.
  - `private_watchlist_hidden`: covered the same way as Task 2's matrix (owner, approved, pending, stranger)
- [ ] **Steps 2–4:** fail, implement, then `pnpm db:reset; pnpm db:test; pnpm db:types` pass.
- [ ] **Step 5: Commit** `feat(db): watchlist that clears when you log a title`

### Task 4: Lists, entries, collaborators

**Files:**
- Create: `supabase/migrations/20261203000000_lists.sql`
- Test: `supabase/tests/lists.test.sql`

**Interfaces:**
- Produces tables:
  - `lists(id bigint identity pk, owner_id fk profiles cascade, name text not null, description text null, is_ranked boolean not null default false, is_collaborative boolean not null default false, created_at, updated_at)`. Checks: `char_length(btrim(name)) between 1 and 100`, description ≤ 1,000 characters.
  - `list_entries(list_id fk lists cascade, title_id fk titles restrict, position int not null, note text null ≤ 280, added_by uuid null fk profiles on delete set null, added_at, pk (list_id, title_id), unique (list_id, position) deferrable initially deferred)`
  - `list_collaborators(list_id fk lists cascade, user_id fk profiles cascade, status text check in ('invited','accepted'), invited_at, pk both)`
- `can_edit_list(p_list_id bigint) returns boolean` (security definer, stable). True for the owner. Also true for an `accepted` collaborator who is still a friend of the owner (mutual accepted follows) and while `is_collaborative` is true.
- RLS:
  - `lists` and `list_entries`: select when `can_see_user(owner)`.
  - `list_collaborators`: select by the owner, by the collaborator, and by anyone who can see the list once it's accepted.
  - No direct writes; changes go only through these RPCs, all granted to `authenticated`:
    - `create_list(p_name, p_description, p_ranked, p_collaborative) returns bigint`
    - `update_list(p_list_id, p_name, p_description, p_ranked, p_collaborative)` (owner only)
    - `delete_list(p_list_id)` (owner only)
    - `add_to_list(p_list_id, p_title_id, p_note) returns void`: appends at the end. A title already there raises `list_duplicate`; the 501st title raises `list_full`.
    - `remove_from_list(p_list_id, p_title_id)`: renumbers positions so they stay 1..n with no gaps.
    - `set_list_note(p_list_id, p_title_id, p_note)`
    - `reorder_list(p_list_id, p_title_ids bigint[])`: the array must be exactly the list's current titles, else `list_reorder_mismatch`.
    - `invite_collaborator(p_list_id, p_username)` (owner only): the invitee must be a friend, else `not_a_friend`; the list must be collaborative, else `list_not_collaborative`.
    - `answer_list_invite(p_list_id, p_accept)`
    - `leave_list(p_list_id)`
    - `remove_collaborator(p_list_id, p_username)` (owner only)
  - Any edit by someone who can't edit raises `42501` (hidden and missing look the same). Each write bumps `lists.updated_at`.
- [ ] **Step 1: Write pgTAP tests**
  - `create_and_fill_list`: A creates a ranked list and adds 3 titles → positions 1, 2, 3
  - `list_name_rules`: a blank name, or a 101-character name → `23514`
  - `list_duplicate` and `list_full`: the 501st title is rejected (insert 500 titles via `generate_series` stubs)
  - `remove_renumbers`: removing #2 of 3 leaves positions 1, 2
  - `reorder_list_exact`: a valid reorder sticks; an array with a missing or extra id → `list_reorder_mismatch`
  - `only_friends_can_collaborate`: inviting someone who doesn't follow back → `not_a_friend`; with mutual follows the invite works, accept, then the collaborator adds a title with `added_by` = collaborator
  - `removed_collaborator_cannot_edit`: after `remove_collaborator`, after the owner unfollows them, or after `is_collaborative` is set false, `add_to_list` by them → `42501`
  - `stranger_cannot_edit`: `42501`
  - `private_lists_hidden`: the visibility matrix (as in Task 2)
  - `account_deletion_keeps_others_lists`: collaborator B adds a title to A's list, then deletes their account → the entry stays with `added_by` null; B's own lists are gone
- [ ] **Steps 2–4:** fail, implement, then `pnpm db:reset; pnpm db:test; pnpm db:types` pass.
- [ ] **Step 5: Commit** `feat(db): ranked and collaborative lists`

### Task 5: Comments, list likes, mentions, notifications and their settings

**Files:**
- Create: `supabase/migrations/20261204000000_comments_notifications.sql`
- Test: `supabase/tests/comments_notifications.test.sql`

**Interfaces:**
- Produces tables:
  - `comments(id bigint identity pk, author_id fk profiles cascade, log_id bigint null fk logs cascade, list_id bigint null fk lists cascade, body text not null, created_at)`. Check: exactly one of `log_id`/`list_id` is set, and `char_length(btrim(body)) between 1 and 1000`. A comment on a log needs that log to have a review (`not_a_review`).
  - `list_likes(user_id, list_id, created_at, pk)`, mirroring piece 2's `review_likes`: you can't like your own list (`cannot_like_own_list`), there's a visibility check first, and `list_like_count(p_list_id) returns int` is security definer.
  - `notifications(id bigint identity pk, recipient_id fk cascade, actor_id fk cascade, kind text check in ('follow','follow_request','follow_accepted','review_like','list_like','comment','mention','list_invite'), log_id null fk cascade, list_id null fk cascade, comment_id null fk cascade, created_at, read_at null)`, with index `(recipient_id, created_at desc)`.
  - `notification_settings(user_id fk cascade, kind text, enabled boolean not null, pk both)`. A missing row means enabled.
- RLS:
  - `comments`: select when the viewer can see the commented-on log or list AND `can_see_user(author_id)`. Insert is via the RPC only. Delete by the author, or by the owner of the log or list.
  - `notifications` and `notification_settings`: owner only. Notification writes happen only in triggers.
- RPCs (authenticated):
  - `post_comment(p_log_id bigint, p_list_id bigint, p_body text) returns bigint`. Pass exactly one target. A hidden target raises `42501`.
  - `delete_comment(p_comment_id)`.
  - `mark_notifications_read(p_before timestamptz default now())`.
  - `unread_notification_count() returns int`.
  - `set_notification_setting(p_kind text, p_enabled boolean)`.
- Triggers (security definer) insert notifications:
  - `follows`: insert accepted → `follow`; insert pending → `follow_request`; update pending→accepted → `follow_accepted` to the follower.
  - `review_likes` insert → `review_like`.
  - `list_likes` insert → `list_like`.
  - `comments` insert → `comment` to the log or list owner, plus `mention` for each distinct `@username` in the body (regex `(^|[^a-z0-9_])@([a-z0-9_]{3,20})`, matched case-insensitively against `profiles.username`).
  - `list_collaborators` insert invited → `list_invite`.

  Each trigger skips when recipient = actor, skips when the recipient's setting for that kind is disabled, and for `mention` skips when the mentioned user can't see the comment's target. A mention of the target's owner who already gets `comment` for the same comment isn't sent twice; they get only `comment`.
- [ ] **Step 1: Write pgTAP tests**
  - `comment_on_review_and_list`: A comments on B's review and on B's list → 2 rows; B gets 2 `comment` notifications
  - `comment_rules`: a 1,001-character body or a blank body → `23514`; commenting on a log without a review → `not_a_review`; commenting on a private user's hidden review → `42501`
  - `delete_comment_rules`: the author can delete; the review owner can delete; a third person's delete affects 0 rows
  - `mention_rules`: in a comment by A on B's review: `@C @C @nobody @A` → C gets exactly 1 `mention` (C can see it), and nobody else gets a `mention`; `@B` → B gets only the `comment`; a mention of private-account D's username where D can't see B's review → no notification
  - `notification_settings_respected`: B disables `comment` → no `comment` row; re-enables → rows again
  - `follow_notifications`: public follow → `follow`; private follow → `follow_request`; approve → `follow_accepted` to the follower
  - `likes_notify`: liking a review and a list → `review_like`/`list_like`; liking your own list → `cannot_like_own_list`
  - `no_self_notifications`: no action creates a notification for its own actor
  - `notifications_private`: as C, B's notifications aren't selectable; `unread_notification_count` as B = number of unread; after `mark_notifications_read` → 0
  - `comments_follow_privacy`: a comment by private user D on public B's review is hidden from strangers and visible to D's approved followers
- [ ] **Steps 2–4:** fail, implement, then `pnpm db:reset; pnpm db:test; pnpm db:types` pass.
- [ ] **Step 5: Commit** `feat(db): comments, list likes, mentions, notifications with per-type settings`

### Task 6: The feed and searching people and lists

**Files:**
- Create: `supabase/migrations/20261205000000_feed_search.sql`
- Test: `supabase/tests/feed_search.test.sql`

**Interfaces:**
- Produces `feed(p_before_at timestamptz default null, p_before_key text default null, p_limit int default 20) returns table(kind text, at timestamptz, key text, actor_id uuid, username text, display_name text, avatar_url text, title_id bigint, media_type text, tmdb_id int, title_name text, poster_path text, rating numeric, review text, contains_spoilers boolean, log_id bigint, list_id bigint, list_name text, list_count int)`.
  - It's `stable` and `security invoker`, so RLS still applies.
  - `kind` is one of `logged`, `reviewed`, `ranked`, `listed`:
    - `logged` / `reviewed`: a movie or show log from an accepted followee, with `source = 'app'`. `reviewed` when it has review text.
    - `ranked`: one row per log with Top 5 picks, timed at the latest pick's save time. That needs a new `top5_picks.created_at timestamptz not null default now()` column, added here.
    - `listed`: a new list, timed at `created_at`.
  - `key` is `kind || ':' || id`.
  - Order: `at desc, key desc`. Keyset paging returns rows where `(at, key) < (p_before_at, p_before_key)`.
  - `p_limit` is clamped to 1..50. Signed-out callers get 0 rows.
- Produces `search_people_lists(q text, max_results int default 10) returns table(kind text, user_id uuid, username text, display_name text, avatar_url text, list_id bigint, list_name text, owner_username text, list_count int, score real)`.
  - It's invoker and uses trigram on `profiles.username`, `profiles.display_name` and `lists.name`, with a GIN trgm index added here and the same thresholds as `search_catalog`.
  - People without a username never appear. Private people do appear (name and avatar only, like a profile page header). Private people's lists appear only to those who can see them.
  - `max_results` is clamped to 50.
- [ ] **Step 1: Write pgTAP tests**
  - `feed_shows_followees_only`: A follows B, not C → B's log appears, C's doesn't; A's own log doesn't
  - `feed_kinds`: B logs (no review) → `logged`; B reviews → `reviewed`; B saves a Top 5 → `ranked`; B creates a list → `listed`
  - `feed_skips_imports`: B's `source='import'` log isn't in the feed
  - `feed_respects_privacy`: A's pending request to private D → nothing of D's; once approved → D's items appear
  - `feed_cursor_no_dupes_on_ties`: B inserts 30 logs in one transaction (identical `created_at`). Paging with limit 7 until empty returns each of the 30 exactly once, in a stable order.
  - `search_finds_people_and_lists`: `'alce'` finds alice; a list named "Train Movies" is found by `'trian movies'`; a private user's list is hidden from strangers
- [ ] **Steps 2–4:** fail, implement, then `pnpm db:reset; pnpm db:test; pnpm db:types` pass.
- [ ] **Step 5: Commit** `feat(db): friends feed with stable paging; search people and lists`

### Task 7: Shared data layer

**Files:**
- Create: `packages/db/src/{social,watchlist,lists,comments,notifications,feed}.ts`
- Modify: `packages/db/src/index.ts`, `packages/db/src/catalog.ts` (`searchCatalog` stays; add `searchPeopleAndLists`)
- Test: `packages/db/src/{lists,comments,notifications}.test.ts` (pure helpers), `packages/db/src/social.integration.test.ts`

**Interfaces:**
- Produces (each takes `client: ScreenbuffClient` first unless noted). Errors map Postgres codes to typed errors, as piece 2's `Top5Error` does: `FollowError { reason: "user_not_found" | "cannot_follow_self" | "request_not_found" }`, `ListError { reason: "duplicate" | "full" | "reorder_mismatch" | "not_a_friend" | "not_collaborative" | "forbidden" }`, `CommentError { reason: "too_long" | "empty" | "not_a_review" | "forbidden" }`. Unknown errors are rethrown.
  - Follows:
    - `followUser(client, username): Promise<"accepted" | "pending">`
    - `unfollowUser`, `answerFollowRequest(client, username, accept)`, `removeFollower`
    - `getFollowState(client, userId): Promise<"self" | "none" | "pending" | "accepted">`
    - `getFollowCounts(client, userId)`
    - `listFollowers(client, userId, page)` and `listFollowing(client, userId, page)`, which return `UserRow[] = { id, username, display_name, avatar_url }[]`
    - `listFollowRequests(client)`
    - `setAccountPrivate(client, isPrivate: boolean)`
  - Watchlist:
    - `addToWatchlist(client, titleId)`, `removeFromWatchlist`
    - `isOnWatchlist(client, titleId): Promise<boolean>`
    - `getWatchlist(client, userId, { before?: { addedAt: string; titleId: number }; limit? })`, which returns `TitleCard[]` with `addedAt`
  - Lists:
    - `createList(client, input: { name: string; description: string | null; ranked: boolean; collaborative: boolean }): Promise<number>`
    - `updateList`, `deleteList`, `addToList(client, listId, titleId, note)`, `removeFromList`, `setListNote`, `reorderList(client, listId, titleIds)`
    - `getList(client, listId): Promise<ListDetail | null>`: the list, the owner, `entries` (with title cards, note and `addedBy` username), accepted `collaborators`, `canEdit`, `likeCount` and `likedByMe`
    - `getUserLists(client, userId): Promise<ListSummary[]>`: name, count, the first 4 posters, and updated time
    - `getListsContaining(client, titleId): Promise<{ listId: number; name: string; contains: boolean }[]>`: your editable lists, for "Add to list"
    - `inviteCollaborator`, `answerListInvite`, `leaveList`, `removeCollaborator`
    - `likeList`, `unlikeList`
    - `validateListName(name): { ok: true; value: string } | { ok: false; reason: "empty" | "too_long" }` (100 characters)
    - `moveEntry(ids: number[], from: number, to: number): number[]`, a pure helper for the reorder UI
  - Comments:
    - `postComment(client, target: { logId: number } | { listId: number }, body): Promise<number>`
    - `deleteComment`
    - `getComments(client, target, { before?: { at: string; id: number }; limit? }): Promise<CommentRow[]>`: author, body, time, and `canDelete`
    - `validateComment(body): { ok: true; value: string } | { ok: false; reason: "empty" | "too_long" }`
    - `mentionsIn(body): string[]`: the distinct lowercase usernames, using the same regex as the SQL
  - Notifications:
    - `getNotifications(client, { before? }): Promise<NotificationItem[]>`: the kind, the actor, the target (title name or list name), and `href` built by `notificationHref(item): string`
    - `unreadNotificationCount`, `markNotificationsRead`
    - `getNotificationSettings(client): Promise<Record<NotificationKind, boolean>>` (all true by default) and `setNotificationSetting`
    - `notificationText(item): string`, with exact copy: `follow` → "@{u} followed you", `follow_request` → "@{u} asked to follow you", `follow_accepted` → "@{u} accepted your follow request", `review_like` → "@{u} liked your review of {title}", `list_like` → "@{u} liked your list {list}", `comment` → "@{u} commented on your {review of {title} | list {list}}", `mention` → "@{u} mentioned you", `list_invite` → "@{u} invited you to edit {list}"
  - Feed: `getFeed(client, { before?: { at: string; key: string }; limit? }): Promise<FeedItem[]>`
  - Search: `searchPeopleAndLists(client, q): Promise<PeopleListResult[]>`
- [ ] **Step 1: Write failing tests**
  - Unit:
    - `validateListName("  ")` → `empty`; 101 characters → `too_long`
    - `validateComment` with 1,001 characters → `too_long`
    - `mentionsIn("hi @Alice and @alice, @bo, email a@b.com")` → `["alice"]` (`bo` is too short; the email isn't a mention)
    - `moveEntry([1,2,3], 0, 2)` → `[2,3,1]`
    - `notificationText` for every kind, with the exact copy above
    - `notificationHref` for each kind: `/u/{u}`, `/settings/requests`, review → `/review/{logId}`, list → `/list/{listId}`
  - Integration (local stack, seeded alice/bob):
    - bob follows alice → `getFollowState` = `accepted`
    - alice creates a list, adds Harbor Lights → `getList` has 1 entry
    - bob comments `@alice nice` on it → alice's `getNotifications` has `comment` but not a duplicate `mention`
    - `getFeed(bob)` shows alice's `listed` item
- [ ] **Step 2: Run `pnpm --filter @screenbuff/db test` and `test:integration`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): shared helpers for follows, watchlist, lists, comments, notifications, feed`

### Task 8: UI components for social and lists

**Source of truth:** `docs/design/system/components/social/*` and `components/lists/ListCard.*`. Match their props and look, built with Tamagui like piece 2's components. Every pressable has an accessible label and a 44pt target.

**Files:**
- Create in `packages/ui/src/components/`: `FollowButton.tsx`, `ProfileHeader.tsx`, `FeedItem.tsx`, `ListCard.tsx`, `UserRow.tsx`, `CommentList.tsx`, `CommentComposer.tsx`, `NotificationRow.tsx`, `ListEntryRow.tsx`
- Test: `packages/ui/src/social.test.tsx`

**Interfaces:**
- Produces:
  - `FollowButton`: `{ state: "none" | "pending" | "accepted"; onPress(): void; loading?: boolean }`. Labels are "Follow", "Requested" and "Following".
  - `ProfileHeader`: the design's props plus `followState`, `onFollow`, `followers: number`, `following: number`, `onOpenFollowers()`, `onOpenFollowing()`. Counts use `en-US` thousands separators. A private account shows a lock icon labelled "Private account".
  - `FeedItem`: `{ verb: "logged" | "reviewed" | "ranked" | "listed"; user; title; rating?; time; poster?; href; children? }`. The verb line reads "logged", "reviewed", "ranked their Top 5 for" and "made a list:".
  - `ListCard`: `{ title; by?; count: number; posters: (string | null)[]; onPress? }`. It shows up to 4 fanned posters (real images through `imageUrl`, with the typographic placeholder when null) and "{n} titles" ("1 title").
  - `CommentComposer`: `{ onSubmit(body): Promise<void>; placeholder?: string }`. It has a 1,000-character counter, and "Post" is disabled when the comment is empty or over the limit.
  - `CommentList`: `{ comments: CommentRow[]; onDelete(id): void }`. @mentions render as links to `/u/{name}`, and "Delete" shows only when `canDelete`.
  - `NotificationRow`: `{ text; time; unread: boolean; onPress }`.
  - `ListEntryRow`: `{ rank?: number; title card; note; editable; onMoveUp?; onMoveDown?; onRemove?; onEditNote? }`. On native it also has drag-to-reorder, as `Top5Editor` does.
- [ ] **Step 1: Write failing tests**
  - `FollowButton` shows "Requested" for `pending`; pressing calls `onPress`
  - `ProfileHeader` with `followers: 1234` shows "1,234"; the lock label appears when private
  - `ListCard` count 1 → "1 title"; 12 → "12 titles"; 0 posters → placeholders, no crash
  - `CommentComposer` "Post" is disabled for an empty or 1,001-character comment
  - `CommentList` renders "@alice" as a link to `/u/alice`; no Delete without `canDelete`
  - `FeedItem` `ranked` shows "ranked their Top 5 for"
- [ ] **Steps 2–4:** fail, implement, then `pnpm --filter @screenbuff/ui test` plus typecheck pass.
- [ ] **Step 5: Commit** `feat(ui): follow button, profile header, feed items, list cards, comments, notifications`

### Task 9: Web: profiles, follows, settings and private accounts

**Files:**
- Modify: `apps/web/app/u/[username]/` (header with counts and follow button; tabs Profile / Diary / Lists / Watchlist; private-account view uses `can_see_user` through `getFollowState` + RLS instead of `profile.is_private`)
- Create: `apps/web/app/u/[username]/followers/page.tsx`, `apps/web/app/u/[username]/following/page.tsx`, `apps/web/app/settings/requests/page.tsx`, `apps/web/app/settings/notifications/page.tsx`
- Modify: `apps/web/app/settings/account/` (a "Private account" switch with help text "Only people you approve can see your activity."), the TopNav (add a bell link, Task 11)
- Test: `apps/web/e2e/social.spec.ts`

**Behavior:**
- **Follow button:** Follow → Requested (private account) or Following. Pressing Following asks "Unfollow @{u}?" with Unfollow and Cancel. Pressing Requested cancels the request.
- **Followers and Following pages:** a `UserRow` list with "Show more" paging. Your own Followers page has "Remove" on each row.
- **Requests page:** each row has "Approve" and "Decline". The empty state reads "No requests right now."
- **Private profile viewed by someone without access:** the header (name, avatar, counts hidden), the lock, "This account is private." and the Follow button.
- **Notification settings:** one switch per kind, labelled "New followers", "Follow requests", "Accepted requests", "Likes on your reviews", "Likes on your lists", "Comments", "Mentions" and "List invitations".
- **Analytics:** `user_followed` when a follow is accepted or requested.
- [ ] **Step 1: Write failing e2e tests**
  - `follow-public`: B follows A → A's profile shows "1" follower; Following → Unfollow → back to "Follow"
  - `private-account-flow`: A turns on Private account; as B, A's profile shows "This account is private."; B follows → "Requested"; as A, Settings → Requests → Approve; as B, A's diary is visible
  - `notification-settings-toggle`: switching off "Comments" persists after a reload
- [ ] **Steps 2–4:** fail, implement, then `pnpm --filter web e2e` (all) pass.
- [ ] **Step 5: Commit** `feat(web): follows, private accounts, follow requests, notification settings`

### Task 10: Web: watchlist and lists

**Files:**
- Create: `apps/web/app/list/[id]/page.tsx` (list detail; the URL is `/list/{id}-{slug}`, using `slugify` with a redirect on a wrong slug, as for titles), `apps/web/app/list/[id]/ListEditor.tsx`, `apps/web/app/lists/new/page.tsx`, `apps/web/app/components/AddToListDialog.tsx`
- Modify: `TitlePage.tsx` (a "Watchlist" toggle button and "Add to list"), the profile Lists and Watchlist tabs
- Test: `apps/web/e2e/lists.spec.ts`

**Behavior:**
- **Title page:** "Watchlist" / "On your watchlist" toggle. "Add to list" opens a dialog with your editable lists as checkboxes, plus "New list".
- **New list form:** Name, Description (optional), "Ranked" switch, "Friends can add to this list" switch (collaborative), then Create.
- **List page:** a header (name, by @owner + collaborators, description, like button with count), then entries (numbered when ranked), then comments.
- **Editing (owner or collaborator):** add titles by search, reorder (up/down buttons), notes, remove. The owner also gets "Invite a friend" (a search among friends), "Delete list" (with confirmation), and remove-collaborator.
- **Invitations:** appear as a notification, and on the list page as an "Accept invitation" / "Decline" banner.
- **Watchlist tab:** a poster grid, newest first. The empty state reads "Nothing on your watchlist yet. Tap Watchlist on any movie or show."
- **Analytics:** `watchlist_added { media_type }`, `list_created { ranked, collaborative }`.
- [ ] **Step 1: Write failing e2e tests**
  - `watchlist-toggle-and-clear-on-log`: add the film → Watchlist tab shows it; log it → gone
  - `create-ranked-list`: create "Train Movies", add 3 titles, move #3 up → order persists after a reload
  - `collaborative-list`: A and B follow each other; A invites B; B accepts; B adds a title → A sees it "added by @B"
  - `list-like-and-comment`: B likes A's list (count 1) and comments "@A great" → A sees both on the list page
- [ ] **Steps 2–4:** fail, implement, then all web e2e pass.
- [ ] **Step 5: Commit** `feat(web): watchlist, lists, collaborative lists, list likes and comments`

### Task 11: Web: review pages and comments, Home feed, notifications, search

**Files:**
- Create: `apps/web/app/review/[logId]/page.tsx` (the review in full, likes, comments), `apps/web/app/notifications/page.tsx`
- Modify: `apps/web/app/home/HomeView.tsx` (a "From people you follow" feed above the catalog rows; the empty state reads "Follow people to see what they're watching." with a link to search), `ReviewCard` links on title pages go to the review page, the TopNav bell (unread count badge, labelled "Notifications, {n} unread"), and `apps/web/app/search/SearchView.tsx` (a "People" and "Lists" group from `searchPeopleAndLists`)
- Test: `apps/web/e2e/feed.spec.ts`

**Behavior:**
- **Feed:** paging with "Show more" through `getFeed`'s cursor. Spoiler reviews keep the spoiler cover.
- **Notifications page:** newest first. Opening it marks everything read; each row links to its `href`.
- **Analytics:** `comment_posted`.
- [ ] **Step 1: Write failing e2e tests**
  - `feed-shows-followed-activity`: B follows A; A logs and reviews the film → B's Home shows "@A reviewed The Long Intermission"
  - `review-comments-and-mention`: B comments on A's review mentioning `@C` → C's bell shows 1, the notifications page reads "@B mentioned you", and the badge clears after opening
  - `search-people-and-lists`: search "alce" → People group shows @alice
- [ ] **Steps 2–4:** fail, implement, then all web e2e pass.
- [ ] **Step 5: Commit** `feat(web): review pages with comments, friends feed, notifications, people and list search`

### Task 12: Mobile: profiles, follows, settings, watchlist and lists

**Files:**
- Modify and create under `apps/mobile/app/`: the `u/[username]` header and tabs, `u/[username]/followers.tsx`, `u/[username]/following.tsx`, `settings/requests.tsx`, `settings/notifications.tsx`, the `settings/account.tsx` private switch, `list/[id].tsx`, `lists/new.tsx`, and the title screen's Watchlist and Add to list buttons (`components/AddToListSheet.tsx`)
- Test: `apps/mobile/.maestro/{follow_and_private,lists}.yaml`

**Behavior:** the same behavior, copy and analytics as Tasks 9–10, laid out per `ui_kits/mobile/{OtherScreens,ProfileTabs}.jsx`. Reordering uses `ListEntryRow`'s drag plus up/down buttons. Any shared non-UI logic goes in `@screenbuff/db`, never copied.

- [ ] **Step 1: Write the Maestro flows.**
  - `follow_and_private.yaml`: sign up, turn Private account on and off; open the seeded alice's profile, Follow → "Following"
  - `lists.yaml`: create a ranked list "Train Movies", add Harbor Lights, see it on the list screen; watchlist the film and see it on the Watchlist tab

  Rules from piece 2's phone tests: no `hideKeyboard`, usernames `'m_' + Date.now()`, and match labels with `.*` when Android adds a value.
- [ ] **Step 2:** `pnpm --filter mobile test`, `pnpm typecheck`, and the `expo export --platform android` bundle check (the flows run in CI's mobile-e2e).
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** All of the above pass.
- [ ] **Step 5: Commit** `feat(mobile): follows, private accounts, watchlist and lists`

### Task 13: Mobile: review comments, feed, notifications, search

**Files:**
- Under `apps/mobile/app/`: `review/[logId].tsx`, `(tabs)/home.tsx` (the feed), a `notifications.tsx` screen reached from a bell in Home's header (with an unread badge), and `(tabs)/search.tsx` (People and Lists groups)
- Test: `apps/mobile/.maestro/feed_and_notifications.yaml`

**Behavior:** the same as Task 11.

- [ ] **Step 1: Write the Maestro flow:** sign up, follow the seeded alice, then open Home and see alice's seeded activity. That needs a seed addition in `supabase/seed.sql` in this task: alice has one review, dated today. It must be of a title no existing test expects to be unrated; check `grep -rn "No ratings yet\|ratingCount" apps/web/e2e apps/mobile/.maestro` first. The Long Intermission is one that can't be used. Then open the bell → "No notifications yet."
- [ ] **Steps 2–4:** as in Task 12.
- [ ] **Step 5: Commit** `feat(mobile): review comments, friends feed, notifications, people and list search`

### Task 14: Docs and go-live notes

**Files:**
- Modify: `docs/analytics/tracking-plan.md` (mark "Lists and friends" live), `docs/runbook.md` ("Privacy and follows": how private accounts work, and where the single rule lives), memory `foundation-status.md` (done by the controller)

- [ ] **Step 1:** Write both doc sections in plain English, and check that the event names match the code (grep the `track(` calls).
- [ ] **Step 2: Commit** `docs: lists and friends live; privacy and follows in the runbook`

---

## How this ships

Three pull requests, the same as piece 2:
1. **Backend** (Tasks 1–7). Merge it and wait for `deploy-db` to go green before the next one.
2. **Web** (Tasks 8–11).
3. **Mobile + docs** (Tasks 12–14).

## Done means

- On the website and the phone: follow people (with requests for private accounts), see their activity in your feed, keep a watchlist, make ranked and collaborative lists, and like and comment with @mentions.
- The bell shows notifications, and each type can be switched off.
- A private account's activity is visible only to people it approved, through every screen and every database path.
