# Safety Tools Implementation Plan (Piece 5, part 1 of 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone can block or mute another person, hide reviews and comments that mention words they don't want to see, choose who can comment on their things, hide a comment on their own review or list, and report a review, comment, list or profile. Tyler, as the only moderator, works through one ranked queue on a phone or computer and can remove content, warn, limit, suspend or ban, and undo any of it. Spam is slowed by daily limits and by stricter rules for brand-new accounts.

**Architecture:** All rules live in the database, like pieces 2–4. Blocking is added to `can_user_see_user`, the one privacy rule, so everything that already respects private accounts (profiles, reviews, lists, comments, feed, search, title pages, mentions, invites) also respects blocks with no per-screen work. Mutes and moderation removals are added where content is listed (feed, title reviews, comments, lists). Moderation runs through security-definer functions that only staff can call. Staff are rows in a `staff` table that only SQL can write. Muted words are matched on the person's own device, so their list never has to be checked on the server. A suspension or ban also sets Supabase's own `auth.users.banned_until`, so the person can't sign in.

**Tech Stack:** Same as pieces 2–4. No new services, secrets or libraries.

**Spec:** `docs/superpowers/specs/2026-11-10-marquee-design.md`: §7 Moderation (items 1, 3, 4 and 5), §3 (Apple guideline 1.2: filtering, reporting, blocking, published contact info; Tyler is the only moderator at launch), §4 Behind the scenes (block/mute), §10 (the moderation dashboard works on web and phone, phone-first). Design: `docs/design/claude-design-brief.md` §H 28–29 and §27 (Settings), and `docs/design/system/ui_kits/mobile/ReportSheet.jsx`.

**Built on pieces 2–4:** their plans' Global Constraints still apply (`docs/superpowers/plans/2026-11-25-logging-core.md`, `2026-11-26-lists-and-social.md`, `2026-12-09-import-export.md`).

**Not in this piece (on purpose):**
- **Part 2 (automatic checks), its own plan later:** AI screening of reviews, comments, bios, list names and usernames before they go public (OpenAI's free moderation check first, Claude for unclear cases); spoiler auto-detection and blurring; the low-priority pass over imported reviews; AI sorting of the report queue; review-bombing alerts; and Cloudflare Turnstile at signup. These need new accounts and keys (OpenAI, Anthropic, Cloudflare), so they wait until Tyler has made those accounts. Part 1 works without them: reports go straight to Tyler's queue.
- **Image hash matching.** Nobody can upload images yet. This piece also locks profile pictures (see decision 11). Hash matching comes with picture uploads.
- **Terms of service and privacy policy** need the attorney and belong to piece 10. This piece adds the community guidelines page with the contact address, which Apple also asks for.
- **Push or email alerts to Tyler about new reports** (piece 10, with push). Until then the queue count shows in the app.

## Decisions Claude made (Tyler can override any of them)

1. **Blocking works both ways and is silent.** Neither person can see the other's profile, reviews, lists, comments or activity, follow, comment, @mention, invite or like. Any follows between you (and pending requests) end, along with shared lists between you (piece 3 already ends collaborations when a follow ends). Their old comments on your things are hidden from everyone, and come back if you unblock. Their past notifications to you are deleted. They aren't told. If they open your profile they see "This account isn't available.", the same text shown for a suspended account, so a block can't be told apart from other reasons.
2. **Muting is one-way and quieter.** You stop seeing that person's reviews, comments, lists and activity in your feed, on title pages and in comment threads, and stop getting notifications from them. They can still see and follow you, and never know. Their profile still opens if you go to it.
3. **Muted words** (up to 100, each 1–50 characters) hide matching reviews and comments behind "Hidden: mentions a muted word" with a "Show" button, like a spoiler. Matching ignores upper and lower case and accents, and only matches whole words ("Rose" hides "rose" but not "Roseanne"). The check runs on your device, so your list never leaves your account.
4. **"Who can comment"** has two choices: "Everyone" (the default) and "People I follow". Someone else gets "Only people {name} follows can comment." You can always comment on your own things.
5. **Hiding a comment:** on your own review or list you can hide any comment. It disappears for everyone except its author, who sees nothing different. You see it dimmed, with "Unhide". Deleting still works as before.
6. **Reporting:** the flag on a review, comment or list, and "Report" in a profile's menu. The reasons are "Spoilers without a warning", "Harassment or hate", "Spam or self-promotion", "Sexual or graphic content", "Someone may be at risk", "Something illegal" and "Something else", plus an optional note of up to 500 characters. Then "Thanks. We'll take a look.", with Mute and Block buttons right there (from the design). After "Someone may be at risk" the screen also says: "If someone is in danger right now, call or text 988 (Suicide & Crisis Lifeline) or call 911." You can't report your own things. Reporting the same thing twice does nothing, and each person can send 20 reports a day. Reports save a copy of the content, so Tyler can still read it after the author edits or deletes it.
7. **The queue** shows one card per reported thing, ranked by how serious the reasons are and how many people reported it. The weights are: something illegal 100, someone at risk 90, sexual 60, harassment 60, spam 30, spoilers 20, something else 10, plus 5 for each extra person who reported it, with older cases first on a tie. Each card has the content, the reasons and notes, who reported it (only staff see this), and the author's account age, past actions and other open reports. Part 2 adds the AI's view to the same card.
8. **Actions and the strike ladder:** Dismiss, Remove, Warn, Limit (7 days), Suspend (14 days) and Ban. The case screen highlights the next step on the ladder, warning, then limit, then suspend, then ban, counting strikes from the last 12 months. Tyler can pick any step, so illegal content can go straight to a ban. Remove can be combined with a strike in one tap. Every action can be undone from "Recent actions".
   - **Removed** review: the text goes (the star rating stays). A removed comment or list is hidden from everyone but its author. A removed profile loses its display name, bio and username, and the person picks a new username the next time they open the app. The old username is reserved so nobody can take it.
   - **Limited:** can still log, rate, like and follow, but can't write review text or comments, make or rename lists, or change their name or bio.
   - **Suspended:** can't sign in until the date, and their profile and everything they made is hidden from everyone.
   - **Banned:** like suspended, but forever.
   - The person sees a short notice at the top of their home screen the next time they're in the app, for example: "Your review of Heat was removed because it broke the community guidelines (harassment). If you think we got this wrong, email support@screenbuff.app."
9. **Anti-spam limits per day:** 100 comments, 200 follows, 20 new lists, 20 reports. **New accounts** (less than 3 days old, or fewer than 3 logs) get 10 comments a day, and can't put links in reviews, comments, their bio or list descriptions ("Links unlock after you've been here a few days."). These limits stop runaway bots without getting in a normal person's way.
10. **Staff:** Tyler's account is made staff with one SQL line in the runbook. No screen can make anyone staff. Staff see a "Moderation" row in Settings, and a link in the web header, each with the count of open cases.
11. **Profile pictures are locked for now.** Nothing in the app sets them, but a crafted request could store any web address as a profile picture, which everyone would then see. This piece clears any stored address and stops anyone writing one until real picture uploads (with screening) exist.
12. **Contact address:** `support@screenbuff.app`, defined once as `SUPPORT_EMAIL` next to `APP_NAME`. It starts working when Tyler buys the domain and sets up email forwarding (added to the going-live checklist).

## Global Constraints

- Everything in pieces 2–4's Global Constraints still applies: single `APP_NAME`, strict TypeScript, Windows + Linux scripts, RLS on every table, warm copy, no personal data in analytics, 44pt tap targets with accessible labels, US region, the design system as the visual source, and shared non-UI logic in `@screenbuff/db`.
- **One privacy rule:** blocks and suspensions go inside `public.can_user_see_user(viewer, owner)`. No new visibility checks elsewhere decide "can the viewer see this person"; mutes and removals are content filters, not visibility.
- **Security-definer functions** use `set search_path = ''`, raise errors whose message equals the code, and get `revoke ... from public` plus explicit grants. Hidden and missing look the same (`42501` or empty). Every `mod_*` function first checks `public.is_staff()` and raises `42501` otherwise.
- **Nobody but staff can learn who reported something,** and nothing tells a person they were blocked, muted or reported.
- **Analytics** (add to `docs/analytics/tracking-plan.md`): `report_sent { reason, target_kind }`, `user_blocked`, `user_muted`, `muted_word_added`, `comment_hidden`, `mod_action { action }`. Never send usernames, content or note text.
- **Copy** in tests is exact as written in this plan.

## Review Focus

1. **A block closes every door.** After A blocks B, B can't reach A by any route: follow, comment, @mention, list invite, like or its notification, and can't see A's profile, reviews, lists, Top 5s, watchlist or comments by direct link, feed, search or a title page. The same holds the other way. → Task 1 `block_closes_every_path`.
2. **Only staff moderate, and reporters stay anonymous.** An ordinary account, crafted requests included, can't call any `mod_*` function, read any report at all (not even the outcome of their own), or read `staff`, `moderation_actions` or snapshots. → Task 2 `moderation_staff_only`.
3. **Removed means gone everywhere at once:** feed, title reviews, review page, comment threads, list pages, search, profile, and the author's followers' views. The author still sees their own removed comment or list with the notice. Undo brings it all back. → Task 2 `removal_hides_everywhere_and_undo_restores`.
4. **Suspensions end on time and bans don't.** A suspended person can't sign in and is invisible until `suspended_until`, then everything is back without anyone acting. A ban never ends. Account deletion still removes everything for either. → Task 2 `standing_ends_on_time`.
5. **Report floods don't drown the queue.** One person reporting the same review 50 times makes one report. A 21st report in a day is refused. 30 people reporting the same comment make one case, not 30. → Task 2 `report_dedupe_and_cap`.

---

### Task 1: Blocks, mutes, who can comment, hidden comments, locked profile pictures

**Files:**
- Create: `supabase/migrations/20261211000000_blocks_mutes.sql`
- Test: `supabase/tests/blocks_mutes.test.sql`
- Modify: `packages/db/src/database.types.ts` (regenerate)

**Interfaces:**
- Produces (tables, RLS on, owner-only `select`, writes only through the functions):
  - `blocks (blocker_id uuid → profiles cascade, blocked_id uuid → profiles cascade, created_at, primary key (blocker_id, blocked_id), check (blocker_id <> blocked_id))`, plus an index on `blocked_id`.
  - `mutes (muter_id, muted_id, created_at)`, the same shape.
  - `muted_words (user_id → profiles cascade, phrase extensions.citext check (char_length(btrim(phrase)) between 1 and 50), created_at, primary key (user_id, phrase))`.
  - `profiles.comment_permission text not null default 'everyone' check in ('everyone','following')`, granted for update to `authenticated`.
  - `comments.hidden_at timestamptz null`.
- Produces (functions):
  - `is_blocked_between(p_a uuid, p_b uuid) returns boolean` (internal, not granted).
  - `can_user_see_user` gains `and not public.is_blocked_between(p_viewer, p_owner)` for viewers other than the owner. (Task 2 adds suspension to the same function.)
  - `block_user(p_username text)`, `unblock_user(p_username text)`, `mute_user(p_username text)`, `unmute_user(p_username text)`. Each raises `user_not_found`, and `cannot_block_self` / `cannot_mute_self`. Blocking deletes follows both ways and notifications between the two.
  - `add_muted_word(p_phrase text)` (raises `too_many_muted_words` past 100), `remove_muted_word(p_phrase text)`.
  - `my_blocks()`, `my_mutes()` `returns table(username text, display_name text, avatar_url text, created_at timestamptz)`.
  - `profile_relationship(p_username text) returns text`: `'self' | 'blocked_by_me' | 'unavailable' | 'ok'`. `'unavailable'` covers "they blocked you", "suspended" and "no such user", all looking the same.
  - `hide_comment(p_comment_id bigint, p_hidden boolean)`: only the owner of the review or list, otherwise `42501`.
  - `post_comment` raises `comments_limited` when the owner's `comment_permission = 'following'` and the owner doesn't follow the caller (accepted).
  - `create_notification` returns false when the recipient blocks or mutes the actor, or they're blocked either way.
  - `comments_select_visible`: hidden comments only for their author and the owner; comments whose author and the content owner are blocked either way, for nobody but the author. The viewer's muted authors are left out of the comments, `feed()` and `title_reviews()`, and `search_people_lists()` leaves out blocked people.
  - `avatar_url`: the migration sets every value to null, revokes update on the column, and adds `check (avatar_url is null)` (named `profiles_avatar_url_locked`, to be dropped when uploads come).

- [ ] **Step 1: Write the failing pgTAP tests:**
  - `block_closes_every_path` (Review Focus 1): with A blocking B, as B, `follow_user`, `post_comment` on A's review and list, an @mention of A, `invite_collaborator` to A, and liking A's review all fail with the codes they use for a hidden target. `select` on A's logs, lists, list entries, top5 picks, favorites, watchlist and comments returns nothing. `feed()`, `title_reviews()` and `search_people_lists()` leave A out. Then the same checks as A toward B. Existing follows and notifications between them are gone, and after `unblock_user` nothing comes back except visibility.
  - `blocked_comments_hidden_and_restored`: B's old comment on A's review is invisible to a third person while blocked, and visible again after unblock.
  - `profile_relationship_states`: the caller themself gives `self`; blocked by me gives `blocked_by_me`; they blocked me and a nonexistent username both give `unavailable`.
  - `mute_filters_but_not_visibility`: after A mutes B, B's reviews leave A's `feed()` and `title_reviews()`, B's comments leave A's view of comments, and B's likes don't notify A, but A can still `select` B's logs and B still sees A's.
  - `muted_words_limits`: the 101st word raises `too_many_muted_words`, the same word twice in different case is stored once, and another user can't read your words.
  - `comments_limited_to_following`: with `comment_permission = 'following'`, someone A doesn't follow gets `comments_limited`, and someone A follows can comment.
  - `hide_comment_owner_only`: the owner hides it; a third person no longer sees it, the author still does, and anyone else calling `hide_comment` gets `42501`.
  - `avatar_url_locked`: updating `avatar_url` as `authenticated` fails.
- [ ] **Step 2: Run** `pnpm db:reset && pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** the tests, plus every older test file (the privacy rule changed). Expected: all PASS. `pnpm db:types`; `pnpm typecheck` passes.
- [ ] **Step 5: Commit** `feat(db): block, mute, muted words, who can comment, hidden comments`.

### Task 2: Reports, staff and moderation actions

**Files:**
- Create: `supabase/migrations/20261211000001_moderation.sql`
- Test: `supabase/tests/moderation.test.sql`
- Modify: `packages/db/src/database.types.ts`

**Interfaces:**
- Produces (tables, RLS on):
  - `staff (user_id uuid pk → profiles cascade, created_at)`. No policies at all.
  - `reports (id bigint identity pk, reporter_id uuid null → profiles on delete set null, target_kind text check in ('review','comment','list','profile'), log_id/comment_id/list_id bigint null → on delete set null, target_user_id uuid not null → profiles cascade, reason text check in ('spoiler','harassment','spam','sexual','self_harm','illegal','other'), note text null check (char_length(note) <= 500), snapshot jsonb not null, status text default 'open' check in ('open','actioned','dismissed'), created_at, resolved_at null)`. A partial unique index allows one open report per `(reporter_id, target_kind, coalesce(log_id, comment_id, list_id), target_user_id)`. No policies.
  - `moderation_actions (id bigint identity pk, staff_id uuid null → profiles set null, target_user_id uuid → profiles cascade, action text check in ('dismiss','remove','warn','limit','suspend','ban','undo'), target_kind text null, log_id/comment_id/list_id bigint null, snapshot jsonb null, reason text null, ends_at timestamptz null, undone_at timestamptz null, created_at)`. No policies.
  - `account_notices (id bigint identity pk, user_id → profiles cascade, message text not null, created_at, seen_at null)`. The owner can `select`.
  - `logs.review_removed_at`, `comments.removed_at`, `lists.removed_at` (timestamptz null). `profiles.limited_until`, `profiles.suspended_until` (timestamptz null; `'infinity'` for a ban).
- Produces (functions):
  - `report_content(p_kind text, p_id text, p_reason text, p_note text) returns void`. `p_id` is the log, comment or list id as text, or the username for `profile`. Raises `42501` for anything you can't see, `cannot_report_own`, `report_limit_reached` (over 20 in 24 hours). A duplicate open report silently does nothing.
  - `is_staff() returns boolean`, granted to `authenticated`.
  - `account_standing(p_user uuid) returns text`: `'ok' | 'limited' | 'suspended'` (a ban is a suspension that ends at `'infinity'`). Internal.
  - `can_user_see_user` also returns false for viewers other than the owner while the owner is suspended.
  - Limited accounts get `account_limited` from `post_comment`, from any log write that sets non-null review text, and from `create_list`/`update_list` and profile updates to `display_name` or `bio` (a `before update` trigger on profiles).
  - Removal filters: `title_reviews`, `feed`, `comments_select_visible`, `lists_select_visible` (and everything reading lists through it) leave out removed rows except for their author. A removed review is stored by moving the text into the action's `snapshot` and setting `logs.review = null`, so the text can't leak through any query.
  - `my_notices() returns setof account_notices` (unseen first, last 30 days), `mark_notices_seen()`.
  - Staff only (each starts with `if not public.is_staff() then raise ... '42501'`):
    - `mod_queue() returns table(case_key text, target_kind text, target_user_id uuid, username text, score int, report_count int, top_reason text, preview text, oldest_at timestamptz)`. A case is all open reports on one target, and `score` follows decision 7.
    - `mod_case(p_case_key text) returns jsonb`: `{ target, current_content, snapshot, reports: [{ reason, note, reporter_username, created_at }], author: { username, joined_at, strikes_12mo, standing, open_cases }, suggested_action }`.
    - `mod_act(p_case_key text, p_remove boolean, p_strike text /* null|'warn'|'limit'|'suspend'|'ban' */, p_reason text) returns bigint`. It resolves every open report in the case (`actioned`, or `dismissed` when nothing was done), writes one `moderation_actions` row per step, writes the notice, and for `suspend`/`ban` sets `profiles.suspended_until` and `auth.users.banned_until` to the same time. A `profile` removal clears `display_name`, `bio` and `username` and adds the old username to `reserved_usernames`.
    - `mod_dismiss(p_case_key text)`.
    - `mod_recent(p_limit int default 50) returns table(id, action, username, target_kind, reason, created_at, undone_at)`.
    - `mod_undo(p_action_id bigint)`: puts back removed text and visibility, lifts the limit or suspension (and `banned_until`), un-reserves a username only if nobody else has claimed it, marks the action `undone_at`, and writes an `undo` row and the notice "We looked again and put things back. Sorry about that."
    - `mod_open_count() returns int`.
- Notice copy (exact):
  - Remove: `Your {review of {Title}|comment|list "{name}"|profile name and bio} was removed because it broke the community guidelines ({reason label}). If you think we got this wrong, email {SUPPORT_EMAIL}.`
  - Warn adds: `Please keep it friendly. Another break may limit your account.`
  - Limit: `Your account is limited until {date}: you can still log and rate, but not write reviews, comments or lists.`
  - Suspend and ban have no notice in the app (the person can't sign in). Sign-in shows `This account is suspended until {date}.` or `This account has been banned.`, plus the support address, mapped from Supabase's "user is banned" error.

- [ ] **Step 1: Write the failing pgTAP tests:**
  - `moderation_staff_only` (Review Focus 2): as a non-staff user, every `mod_*` function raises `42501`, and `select` on `staff`, `reports` and `moderation_actions` returns nothing, even for the reporter's own report.
  - `report_dedupe_and_cap` (Review Focus 5): the same report 50 times makes one row; the 21st distinct report in 24 hours raises `report_limit_reached`; 30 reporters on one comment are one `mod_queue` row with `report_count = 30`.
  - `report_rules`: you can't report your own content, or anything you can't see (`42501`), and the snapshot holds the text as it was.
  - `queue_ranking`: an `illegal` case outranks a `spam` case with 5 reporters, and ties go to the older case.
  - `removal_hides_everywhere_and_undo_restores` (Review Focus 3): after removing a review, a comment and a list, a follower of the author sees none of them in `feed`, `title_reviews`, `logs`, `comments` or `lists` select, and `search_people_lists`. The author sees their comment and list and gets the notice. `mod_undo` restores the review text, the comment and the list.
  - `strike_ladder`: `suggested_action` goes warn, then limit, then suspend, then ban, as strikes add up, and ignores strikes older than 12 months.
  - `limited_account_rules`: a limited user can log and rate, but review text, comments, new lists, renames and bio edits raise `account_limited`, until `limited_until` passes.
  - `standing_ends_on_time` (Review Focus 4): a suspended user is invisible to others and has `auth.users.banned_until` set; after moving `suspended_until` into the past they're visible with nothing else changed; a ban's `suspended_until` is `'infinity'`; `delete_my_account` as a limited user still works.
  - `profile_removal`: display name, bio and username are cleared, and the old username can't be claimed until undo.
- [ ] **Step 2: Run** `pnpm db:reset && pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run** all database tests. Expected: PASS. `pnpm db:types`; `pnpm typecheck` passes.
- [ ] **Step 5: Commit** `feat(db): reports, the moderation queue, actions, strikes and notices`.

### Task 3: Daily limits and new-account rules

**Files:**
- Create: `supabase/migrations/20261211000002_rate_limits.sql`
- Test: `supabase/tests/rate_limits.test.sql`

**Interfaces:**
- Produces:
  - `is_new_account(p_user uuid) returns boolean`: profile under 3 days old, or fewer than 3 logs. Internal.
  - `contains_link(p_text text) returns boolean`: true for `http://`, `https://`, `www.`, or a word ending in `.com .net .org .io .co .app .xyz .ly .gg .tv .me .link .club .shop` (case-insensitive). Internal, immutable.
  - Limits raise `daily_limit_reached` (comments 100, or 10 for new accounts; follows 200; lists 20), counting the caller's rows from the last 24 hours. Reports are already capped by Task 2.
  - New accounts get `links_not_allowed_yet` for a link in review text, a comment, a bio or a list description.
  - Indexes to keep the counts fast: `comments (author_id, created_at)`, `follows (follower_id, created_at)`, `lists (owner_id, created_at)`.
- [ ] **Step 1: Write the failing pgTAP tests:** `comment_daily_limit` (the 101st fails; a new account's 11th fails), `follow_and_list_limits`, `new_account_links` (blocked in each of the four places, allowed once the account is 3 days old with 3 logs), and `contains_link_cases` (`"Se7en"`, `"Mr. Robot"`, `"9.5/10"` and `"Ocean's Eleven"` are not links; `"site.com"`, `"WWW.x.org"` and `"bit.ly/abc"` are).
- [ ] **Step 2: Run** `pnpm db:reset && pnpm db:test`. Expected: FAIL.
- [ ] **Step 3: Write the migration.** The limits go in `post_comment`, `follow_user` and `create_list`. Links go in `logs_before_write`, `post_comment`, `update_list`/`create_list` and the profiles update trigger from Task 2.
- [ ] **Step 4: Run** all database tests. Expected: PASS. Older e2e seed users must not hit the new-account rule: e2e creates accounts that already have 3 logs, or tests opt out by backdating `profiles.created_at` in their setup helper.
- [ ] **Step 5: Commit** `feat(db): daily limits and new-account link rules`.

### Task 4: Shared data layer

**Files:**
- Create: `packages/db/src/safety.ts`, `packages/db/src/moderation.ts`, `packages/db/src/muted-words.ts`, `packages/db/src/safety.test.ts`, `packages/db/src/muted-words.test.ts`, `packages/db/src/moderation.integration.test.ts`
- Modify: `packages/db/src/index.ts`, `packages/db/src/profile-access.ts`, the existing error-code-to-copy helper (add the new codes), `packages/config` (`SUPPORT_EMAIL`)

**Interfaces:**
- Produces:
```ts
export const SUPPORT_EMAIL = "support@screenbuff.app"; // next to APP_NAME
export type ReportReason = "spoiler" | "harassment" | "spam" | "sexual" | "self_harm" | "illegal" | "other";
export type ReportTarget = { kind: "review" | "comment" | "list"; id: number } | { kind: "profile"; username: string };
export const REPORT_REASONS: { id: ReportReason; label: string }[]; // decision 6, in that order
export async function reportContent(c: Client, t: ReportTarget, reason: ReportReason, note: string | null): Promise<void>;
export async function blockUser(c: Client, username: string): Promise<void>;   // and unblockUser, muteUser, unmuteUser
export async function listBlocked(c: Client): Promise<PersonRow[]>;          // and listMuted
export async function getMutedWords(c: Client): Promise<string[]>;           // and addMutedWord, removeMutedWord
export async function setCommentPermission(c: Client, p: "everyone" | "following"): Promise<void>;
export async function hideComment(c: Client, commentId: number, hidden: boolean): Promise<void>;
export async function getNotices(c: Client): Promise<{ id: number; message: string; createdAt: string }[]>; // and markNoticesSeen
export function mutedMatch(text: string, phrases: string[]): string | null;   // the matched phrase, or null
// moderation.ts (staff only)
export async function isStaff(c: Client): Promise<boolean>;
export async function getQueue(c: Client): Promise<QueueCase[]>;
export async function getCase(c: Client, key: string): Promise<ModCase>;
export async function act(c: Client, key: string, opts: { remove: boolean; strike: null | "warn" | "limit" | "suspend" | "ban"; reason: string }): Promise<void>;
export async function dismiss(c: Client, key: string): Promise<void>;
export async function getRecent(c: Client): Promise<RecentAction[]>;     // and undo(c, id)
export async function getOpenCount(c: Client): Promise<number>;
```
- `ProfileAccess` gains `relationship: "self" | "blocked_by_me" | "unavailable" | "ok"`.
- New error copy (exact): `comments_limited` → `Only people {name} follows can comment.`; `account_limited` → `Your account is limited right now, so you can't post this.`; `daily_limit_reached` → `That's the limit for today. Try again tomorrow.`; `links_not_allowed_yet` → `Links unlock after you've been here a few days.`; `report_limit_reached` → `You've sent a lot of reports today. We'll get to them.`; `too_many_muted_words` → `You can mute up to 100 words.`
- [ ] **Step 1: Write the failing tests:** `mutedMatch` (case, accents, whole words, phrases with spaces, `"Rose"` vs `"Roseanne"`, an empty list), the error copy above, and integration tests for report → queue → act → notice → undo against the local stack with a staff user made by SQL in the test helper.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/db test` and `test:integration`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): safety and moderation in the shared data layer`.

### Task 5: UI components

**Files:**
- Create in `packages/ui/src/components/`: `RadioRow.tsx`, `ReportSheet.tsx`, `MutedCollapse.tsx`, `ActionMenu.tsx`, `NoticeBanner.tsx`, `ModCaseCard.tsx`, `ModActionBar.tsx`
- Modify: `ReviewCard.tsx`, `CommentList.tsx`, `ProfileHeader.tsx`, `index.ts`, and the component tests

**Interfaces:**
- `ReportSheet({ what: "review" | "comment" | "list" | "profile", authorName, onSend(reason, note), onMute, onBlock, onClose })` follows `ui_kits/mobile/ReportSheet.jsx`: the title `Report this {what}`, the reasons as radio rows, the note (`Anything we should know? (optional)`) shown once a reason is picked, `Send report` (disabled until a reason), then `Mute {first name}` and `Block {first name}`. After sending it shows `Thanks. We'll take a look.` (plus the 988 line for `self_harm`, decision 6).
- `MutedCollapse({ phrase, children })` shows `Hidden: mentions a muted word` and `Show`, and is used by `ReviewCard` and `CommentList` when `mutedMatch` finds a phrase.
- `ActionMenu` is the "⋯" menu, with its items passed in (Report, Mute, Block, Hide comment, Unhide).
- `CommentList` gains a dimmed hidden state with `Unhide` for the owner, and `Removed by Screenbuff` for the author's own removed comment.
- `ProfileHeader` gains the states `blocked_by_me` (`You blocked @{username}` and `Unblock`) and `unavailable` (`This account isn't available.`, with no stats or buttons).
- `ModCaseCard` (queue row: preview, top reason chip, `{n} reports`, `@username`, strikes) and `ModActionBar` (Dismiss, Remove, Warn, Limit 7 days, Suspend 14 days, Ban, with the suggested one marked "Suggested" and a confirm step for Suspend and Ban). Phone-first: one column, 44pt buttons, usable one-handed.
- [ ] **Step 1: Write the failing tests:** each component renders without development warnings, and the report sheet's button stays disabled until a reason is picked, shows the note only after, shows the 988 line only for `self_harm`, and every control has an accessible label.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/ui test`. Expected: FAIL.
- [ ] **Step 3: Implement** with tokens from the design system only.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): report sheet, muted-word collapse, action menu, notices and moderation cards`.

### Task 6: Web screens

**Files:**
- Create: `apps/web/app/settings/safety/page.tsx` (blocked accounts, muted accounts, muted words, who can comment), `apps/web/app/admin/page.tsx` (queue and Recent actions tabs), `apps/web/app/admin/[caseKey]/page.tsx`, `apps/web/app/guidelines/page.tsx`, `apps/web/e2e/safety.spec.ts`
- Modify: the review page, review cards on title pages and in the feed, comment threads, the list page, the profile page (menu and states), the home page (notice banner), the settings index, the header (staff link with count), and sign-in (suspended/banned messages)

- [ ] **Step 1: Write the failing e2e tests** (`safety.spec.ts`, one browser context per account):
  - **Report and remove:** B reports A's review for harassment, then a staff account sees it first in `/admin`, removes it with a warning, and A sees the notice on home while the review text is gone for B. Undo from Recent actions brings it back.
  - **Block:** A blocks B, and B then sees `This account isn't available.` on A's profile and A's review missing from the title page. A unblocks.
  - **Muted word:** A mutes `"twist"`, and a review containing "Twist" shows `Hidden: mentions a muted word` until `Show` is clicked.
  - **Who can comment:** A sets `People I follow`, and B sees `Only people {A's name} follows can comment.`
  - **Not staff:** `/admin` for a normal account shows the not-found page.
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/web e2e safety`. Expected: FAIL.
- [ ] **Step 3: Implement.** `/admin` pages check `isStaff` on the server and return `notFound()` otherwise. `/guidelines` is public and covers: be kind, no harassment or hate, tag spoilers, no spam, nothing sexual or illegal, what happens when you break the rules (the ladder), how to report, how to appeal, copyright notices (to `SUPPORT_EMAIL`), and the contact address. It's linked from Settings, the report sheet and the site footer.
- [ ] **Step 4: Run** the e2e tests and the whole web suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): report, block, mute, muted words, comment controls and the moderation dashboard`.

### Task 7: Mobile screens

**Files:**
- Create: `apps/mobile/app/settings/safety.tsx`, `apps/mobile/app/admin/index.tsx`, `apps/mobile/app/admin/[caseKey].tsx`, `apps/mobile/app/guidelines.tsx`, `apps/mobile/.maestro/report_and_block.yaml`
- Modify: `ReviewScreen.tsx`, `TitleScreen.tsx`, `Comments.tsx`, the list screen, `ProfileView.tsx`, the home feed (notice banner), settings, and sign-in, the same as Task 6

- [ ] **Step 1: Write the failing Maestro flow** `report_and_block.yaml`: open a seeded review by another user, open ⋯, Report, pick "Spam or self-promotion", Send report, see `Thanks. We'll take a look.`, tap `Block`, and then that person's profile shows `You blocked @{username}`. Unblock.
- [ ] **Step 2:** It runs in CI only (`mobile-e2e`). Expected: FAIL.
- [ ] **Step 3: Implement.** Admin screens are reached only from the staff-only Settings row, and also check `isStaff` and go back if false.
- [ ] **Step 4:** `pnpm --filter @screenbuff/mobile typecheck` and its tests pass, and `expo export --platform android` bundles. The flow is confirmed by the PR's `mobile-e2e` run.
- [ ] **Step 5: Commit** `feat(mobile): report, block, mute, muted words, comment controls and moderation`.

### Task 8: Runbook, checklist and analytics

**Files:**
- Modify: `docs/runbook.md`, `docs/analytics/tracking-plan.md`, `CLAUDE.md`

- [ ] **Step 1:** Add a runbook section, "Moderation (piece 5)":
  - Making Tyler staff: one SQL line in the Supabase SQL editor, with Tyler's username filled in. Removing staff is the same line with `delete`.
  - A daily routine: open Moderation and work top to bottom (dismiss, remove, or remove plus strike), with the ladder from decision 8.
  - How to undo a mistake (Recent actions).
  - Appeals: they come by email, and Tyler undoes the action if they agree.
  - What each person sees at each standing.
  - What to do about something illegal: remove and ban, keep the snapshot, and ask the attorney about reporting it (child abuse imagery is reported to NCMEC by law, but no images can be uploaded yet).
- [ ] **Step 2:** Add these to the going-live checklist: set up email forwarding for `support@screenbuff.app` once the domain is bought, register a DMCA designated agent with the US Copyright Office (a small fee, done by Tyler), and make Tyler staff on the live site. Add the 6 analytics events to the tracking plan.
- [ ] **Step 3:** Update `CLAUDE.md` Status: piece 5 part 1 built, and part 2 (automatic checks) needs OpenAI, Anthropic and Cloudflare accounts first.
- [ ] **Step 4:** `pnpm format:check` passes.
- [ ] **Step 5: Commit** `docs: moderation runbook, going-live items and analytics events`.

## Shipping

Two pull requests, like piece 4:
1. **Backend** (Tasks 1–4). Merge, then wait for `deploy-db` to go green.
2. **Screens** (Tasks 5–8). Then make Tyler staff on the live site (runbook) and try one report end to end with a second account.
