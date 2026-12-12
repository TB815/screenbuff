# Edit profile and change username Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Edit profile screen (name, bio, username) on web and phone, with 30-day username rules enforced in the database.

**Architecture:** One migration adds `profiles.username_changed_at`, a `username_holds` table, a new `claim_username` body and a `username_redirect` lookup. `packages/db` gets the client helpers and copy. Web and phone each get a settings screen, an own-profile button and an old-name forward.

**Tech Stack:** Postgres/pgTAP (Supabase), TypeScript, Next.js 16, Expo Router, Tamagui (`@screenbuff/ui`), Vitest, Playwright, Maestro.

**Spec:** `docs/superpowers/specs/2026-12-12-profile-editing-design.md`

## Global Constraints

- Username format unchanged: `^[a-z0-9_]{3,20}$`, case-insensitive, reserved list unchanged.
- Display name ≤ 50 characters, bio ≤ 300 (existing checks). Trimmed; empty saves as null.
- Cooldown: 30 days from `username_changed_at`. The first claim (username was null) never checks or sets it.
- Hold: the old name is held for exactly 30 days (`held_until = now() + interval '30 days'`).
- Copy (exact): cooldown error `"You can change your username again on {Month D}."`; hint under the field `"You can change it once every 30 days."`, or when locked `"You can change it again on {Month D}."`; limited/links reuse `SAFETY_ERROR_COPY`.
- `packages/ui` must not import `packages/db`. Migrations backward-compatible. Nothing at build time needs settings.
- Analytics: `profile_edited` (no properties) and `username_changed` (no properties); never a username or text.
- Max 2 Playwright workers locally.

## Review Focus

1. Another user tries to claim a held name → `username_taken`, not success.
2. Owner switches back to their held name inside the cooldown → allowed, and the name they leave becomes held.
3. A limited or suspended account calls `claim_username` to change (not first-claim) → `account_limited` / `account_suspended`.
4. Profile-removed person (username null) picks a new name the day after a change → allowed (first-claim path).
5. `/u/oldname` for a holder who is suspended/banned, or whose hold expired → normal not-found, no forward.

---

### Task 1: Database rules

**Files:**
- Create: `supabase/migrations/20261214000000_profile_editing.sql`
- Create: `supabase/tests/profile_editing.test.sql`
- Modify: `packages/db/src/database.types.ts` (regenerate or hand-add the column, table and function)

**Interfaces:**
- Produces: `profiles.username_changed_at timestamptz null`; `public.username_holds(name citext pk, user_id uuid → profiles on delete cascade, held_until timestamptz not null)` with RLS on and no grants; `claim_username(desired text) returns profiles` (same signature, new errors `username_cooldown`, `account_limited`, `account_suspended`); `username_redirect(p_name text) returns text` (current username or null), executable by `anon, authenticated`.

- [ ] **Step 1: Write `profile_editing.test.sql`** asserting, with two users A and B and a fake clock via direct `update ... set username_changed_at`:
  - first claim by A succeeds and leaves `username_changed_at` null;
  - A changes `alpha → alpha2`: succeeds, sets `username_changed_at`, creates hold `alpha` for A with `held_until` ≈ now()+30 days;
  - B claiming `alpha` throws `username_taken`;
  - A changing again (`alpha3`) throws `username_cooldown`;
  - A switching back to `alpha` succeeds; `alpha2` is now held for A; the `alpha` hold is gone;
  - after setting A's hold `held_until` to the past, B can claim it;
  - A limited (insert an active limit the way `moderation.test.sql` does) changing throws `account_limited`;
  - A with username null (removed profile) claims a new name with `username_changed_at` inside 30 days: succeeds;
  - `username_redirect('alpha2')` returns A's current username as anon; returns null when the hold expired and when A is suspended;
  - anon cannot `select` from `username_holds`; authenticated cannot either.
- [ ] **Step 2: Run** `pnpm db:test` (or `supabase test db`). Expected: FAIL (missing column/table).
- [ ] **Step 3: Write the migration.** `claim_username` keeps its existing checks, then: delete expired holds; lock the caller's row; no-op if unchanged; if the current username is not null run `assert_can_post(uid)`, allow without cooldown only when a live hold on `clean` belongs to the caller, else raise `username_cooldown` when `username_changed_at > now() - interval '30 days'`; raise `username_taken` when a live hold belongs to someone else; update (setting `username_changed_at = now()` only on a change); on change delete the caller's hold on `clean` and upsert a hold on the old name. `username_redirect` is `stable security definer`, returns null when `person_unavailable(holder)`.
- [ ] **Step 4: Run** the database tests. Expected: PASS, and all existing pgTAP files still pass.
- [ ] **Step 5: Commit** `feat(db): username changes once every 30 days, old names held and forwarded`.

### Task 2: Shared helpers in `packages/db`

**Files:**
- Modify: `packages/db/src/username.ts`, `packages/db/src/profile.ts`, `packages/db/src/index.ts`
- Create: `packages/db/src/profile-edit.ts`, `packages/db/src/profile-edit.test.ts`
- Modify: `packages/db/src/profile.test.ts` (or `username.test.ts` if that is where copy is tested)

**Interfaces:**
- Produces:
  - `UsernameReason` gains `"cooldown"`; `usernameErrorCopy("cooldown")` is not used for the date message (see below).
  - `USERNAME_COOLDOWN_DAYS = 30`
  - `usernameNextChangeAt(changedAt: string | null, now?: Date): Date | null` — null when a change is allowed now.
  - `usernameLockedCopy(next: Date): string` → `"You can change it again on December 30."` (en-US, month + day, UTC).
  - `usernameCooldownErrorCopy(next: Date): string` → `"You can change your username again on December 30."`
  - `cleanProfileDetails(input: { displayName: string; bio: string }): { ok: true; value: { display_name: string | null; bio: string | null } } | { ok: false; field: "displayName" | "bio"; message: string }` — trims, empty → null, over-length messages `"Names can be up to 50 characters."` / `"Bios can be up to 300 characters."`
  - `updateProfileDetails(client, details: { display_name: string | null; bio: string | null }): Promise<void>` — throws `SafetyError` via `failSafety`.
  - `changeUsername(client, desired: string): Promise<Profile>` — like `claimUsername`, maps `username_cooldown` → `UsernameError("cooldown")`, `account_limited`/`account_suspended` → `SafetyError`.
  - `usernameRedirect(client, name: string): Promise<string | null>`

- [ ] **Step 1: Write tests** for `usernameNextChangeAt` (null when never changed; date 30 days on when changed 1 day ago; null when changed 31 days ago), both copy functions (`2026-12-30T12:00Z` → "December 30"), and `cleanProfileDetails` (trim, empty → null, 51-char name and 301-char bio rejected with the exact messages; 50/300 accepted).
- [ ] **Step 2: Run** `pnpm --filter @screenbuff/db test`. Expected: FAIL.
- [ ] **Step 3: Implement** and export from `index.ts`.
- [ ] **Step 4: Run** tests and `pnpm --filter @screenbuff/db typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): profile editing helpers`.

### Task 3: Website screens

**Files:**
- Create: `apps/web/app/settings/profile/page.tsx`, `apps/web/app/settings/profile/ProfileForm.tsx`
- Modify: `apps/web/app/settings/account/AccountSettings.tsx` (first link: "Edit profile" → `/settings/profile`)
- Modify: `apps/web/app/u/[username]/ProfileView.tsx` (own profile: "Edit profile" link button to `/settings/profile`)
- Modify: `apps/web/app/u/[username]/page.tsx` (before `notFound()` and in metadata: `usernameRedirect`; when it returns a name, `redirect("/u/" + name)` keeping any `?tab=`)
- Create: `apps/web/e2e/profile-edit.spec.ts`

- [ ] **Step 1: Write the e2e spec:** signed-in user opens Settings → Edit profile, saves a name and bio, sees them on their profile; changes username, is shown the new profile, sees the locked hint with a date; `/u/<old>` lands on `/u/<new>`; a second change shows the cooldown message; a bio with a link from a new account shows "Links unlock after you've been here a few days."
- [ ] **Step 2: Run** it (`pnpm --filter web exec playwright test profile-edit --workers=2`). Expected: FAIL.
- [ ] **Step 3: Implement.** The page is signed-in only (same gate as `/settings/account`), loads `getMyProfile`. The form has Name, Bio (multiline) and Username fields, one **Save** button that saves details then (only if changed) the username, shows field errors inline, shows "Saved." on success, and tracks `profile_edited` / `username_changed`. After a username change, `router.refresh()`.
- [ ] **Step 4: Run** the spec, `pnpm --filter web test`, typecheck, lint. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): edit profile and change username`.

### Task 4: Phone screens

**Files:**
- Create: `apps/mobile/app/settings/profile.tsx`
- Modify: `apps/mobile/app/settings/account.tsx` (first item "Edit profile")
- Modify: `apps/mobile/components/ProfileView.tsx` (own profile: "Edit profile" button)
- Modify: `apps/mobile/app/u/[username]/index.tsx` (on not-found, `usernameRedirect`, then `router.replace`)
- Create: `apps/mobile/.maestro/edit_profile.yaml`

- [ ] **Step 1: Write the Maestro flow:** sign in, open Edit profile from the profile button, save a name and bio, change username, check the profile shows the new name and the locked hint.
- [ ] **Step 2: Implement** the screen with the same fields, copy and order as the website, using `@screenbuff/ui` and the shared helpers.
- [ ] **Step 3: Run** `pnpm --filter mobile typecheck` and lint. Expected: PASS. (Maestro runs in CI's `mobile-e2e`.)
- [ ] **Step 4: Commit** `feat(mobile): edit profile and change username`.

### Task 5: Docs

**Files:** `docs/runbook.md` (short "Profiles and usernames" section), `docs/analytics/tracking-plan.md` (two events), `docs/launch-test-checklist.md` (section 11 lines become real checks), `CLAUDE.md` (status line).

- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Commit** `docs: profile editing`.
