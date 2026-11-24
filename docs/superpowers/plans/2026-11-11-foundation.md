# Foundation Implementation Plan (Piece 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working, deployed skeleton of Screenbuff. A person can open the website or the phone app, sign up with email (Google when configured, Apple once the Apple account exists), pick a username, see a placeholder Home, sign out, and delete their account. Tests, error tracking, analytics, and deploys run automatically.

**Architecture:** A Turborepo monorepo with `apps/web` (Next.js) and `apps/mobile` (Expo Router) sharing code from `packages/*`. Supabase provides Postgres, auth and storage. The schema lives in SQL migrations, has row-level security, and is tested with pgTAP. The look comes from the Claude Design system in `docs/design/system/`, translated into shared tokens in `packages/ui/src/tokens.ts`.

**Tech Stack:** TypeScript, pnpm, Turborepo, Next.js (App Router), Expo + Expo Router, Tamagui, Supabase (CLI + local Docker stack), Zod, Vitest, Playwright, Maestro, Sentry, PostHog, GitHub Actions, Vercel, Expo EAS.

**Spec:** `docs/superpowers/specs/2026-11-10-marquee-design.md` (§3 Constraints, §4 Switching & accounts, §5 Tech stack, §10–11)

**Not in this piece (on purpose):** the TMDB catalog and title pages (piece 2), Turnstile and trust levels (piece 5; it needs a mobile captcha story), data export (piece 4), subscriptions (piece 9), and the design system's media, social and stats components (built in the pieces that need them).

## Before you start (Tyler, one-time, ~1 hour)

Claude can't create these accounts for you. Each one is free at this stage.

1. **Docker Desktop** for Windows. It runs a private copy of the database on your computer for testing.
2. **GitHub:** create an empty private repo named `screenbuff` and tell Claude its address.
3. **Supabase:** create a project named `screenbuff-prod` (US East region). Tell Claude when it's done; Claude can see it through the connected Supabase tools.
4. **Vercel and Sentry:** sign in with GitHub. PostHog is already connected.
5. **Expo:** create an account at expo.dev. To test on your phone, install **Expo Go** or a dev build.
6. *(Can wait.)* Google sign-in needs a Google Cloud OAuth client; Claude will walk you through it. Apple sign-in waits for the LLC → D-U-N-S → Apple Developer account.

## Global Constraints

- The app name exists in exactly one place: `packages/config/src/brand.ts` exports `APP_NAME = "Screenbuff"`. No other file hard-codes "Screenbuff" in user-facing text (spec header note).
- TypeScript strict mode everywhere; Node 24 LTS; pnpm workspaces. Use the latest stable Next.js, Expo SDK, and Tamagui at install time, pinned by the lockfile.
- All scripts must work on **Windows** (Tyler's machine) and Linux (CI). Use cross-platform tools (`rimraf`, `cross-env`), with no bash-only syntax in `package.json`.
- US-only at launch, but region-aware: country fields are ISO 3166-1 alpha-2 `char(2)`, defaulting to `'US'` (§10).
- Profiles are **public by default**, and `is_private` defaults to `false` (§11).
- Sign-in methods: **email one-time code** (6 digits, so no password and no deep links needed), Google, and Apple. Apple sign-in sits behind the config flag `AUTH_APPLE_ENABLED` and stays off until the Apple account exists (§4, §10).
- Every table has row-level security enabled, with no exceptions.
- Copy tone: short, warm, never "Submit," "Content," or "Engagement" (design brief §10). Errors say what to do next.
- Never send email addresses or other personal info to analytics or error tracking.
- Accessibility floor: tap targets ≥ 44×44pt, and every interactive element has an accessible label (brief §9).

## Review Focus

1. **Usernames that differ only by capitalization** ("Tyler" vs "tyler") must count as the same name. They're stored lowercased, and the database rejects duplicates → Task 3, `profiles_username_case_insensitive`.
2. **Google/Apple sign-ups arrive with no username.** Those users must be sent to "choose a username" before anything else, on both web and mobile, and must never reach Home without one → Task 6 `redirects-to-onboarding` and Task 7 `onboarding-gate` flow.
3. **One user editing another user's profile.** The database must refuse even when the request is crafted by hand → Task 3, `profiles_rls_update_others_denied`.
4. **A wrong or expired 6-digit code.** Show friendly copy, leave the sign-in screen usable, and don't crash → Task 6 `wrong-code` test and Task 7 Maestro `wrong_code.yaml`.
5. **Account deletion has to remove everything** (Apple requires in-app deletion). The auth user and profile are both gone, and the username becomes free again → Task 3, `delete_my_account_removes_everything`.

---

### Task 1: Monorepo skeleton and brand config

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.nvmrc` (`24`), `.gitignore`, `eslint.config.mjs`, `.prettierrc`
- Create: `packages/config/package.json`, `packages/config/src/brand.ts`, `packages/config/src/index.ts`
- Test: `packages/config/src/brand.test.ts`

**Interfaces:**
- Produces: `@screenbuff/config` exporting `APP_NAME: string`, `APP_TAGLINE: string`. The root scripts `pnpm lint`, `pnpm typecheck` and `pnpm test` run across all workspaces through Turborepo.

- [ ] **Step 1: Write the failing test**

```ts
import { APP_NAME, APP_TAGLINE } from "./brand";
test("brand constants are defined", () => {
  expect(APP_NAME).toBe("Screenbuff");
  expect(APP_TAGLINE).toBe("Log every movie and show. See what everyone thought.");
});
```

- [ ] **Step 2: Run `pnpm --filter @screenbuff/config test`.** Expected: FAIL (module not found).
- [ ] **Step 3: Create the workspace files and `brand.ts`.** Turborepo pipeline tasks: `build`, `lint`, `typecheck`, `test`, `dev`.
- [ ] **Step 4: Run `pnpm test && pnpm typecheck && pnpm lint`.** Expected: all pass.
- [ ] **Step 5: Commit** `chore: monorepo skeleton with brand config`

### Task 2: Environment validation

**Files:**
- Create: `packages/config/src/env.ts`, `.env.example`
- Test: `packages/config/src/env.test.ts`

**Interfaces:**
- Produces: `parsePublicEnv(source: Record<string, string | undefined>): PublicEnv` and `parseServerEnv(source): ServerEnv`. Both use Zod schemas and throw `Error` with a message naming every missing variable.
  - `PublicEnv = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; POSTHOG_KEY?: string; SENTRY_DSN?: string; AUTH_APPLE_ENABLED: boolean; AUTH_GOOGLE_ENABLED: boolean }`
  - `ServerEnv = PublicEnv & { SUPABASE_SERVICE_ROLE_KEY: string }`
  - The flags parse from the strings `"true"`/`"false"` and default to `false`.

- [ ] **Step 1: Write failing tests**
  - `throws naming SUPABASE_URL and SUPABASE_ANON_KEY when both are missing` (assert both names appear in the message)
  - `AUTH_APPLE_ENABLED defaults to false`
  - `AUTH_GOOGLE_ENABLED "true" parses to true`
  - `rejects SUPABASE_URL that is not a URL`
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement `env.ts`.** Write `.env.example` with every key and a one-line comment explaining each in plain English. No real values.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(config): validated environment variables`

### Task 3: Database: profiles, usernames, account deletion

**Files:**
- Create: `supabase/config.toml` (via `supabase init`), `supabase/migrations/<timestamp>_profiles.sql`, `supabase/seed.sql`
- Test: `supabase/tests/profiles.test.sql` (pgTAP)

**Interfaces:**
- Produces table `public.profiles`:
  - `id uuid primary key references auth.users on delete cascade`
  - `username citext unique null`, with the check `username ~ '^[a-z0-9_]{3,20}$'` (stored lowercase)
  - `display_name text null` (≤ 50 chars), `bio text null` (≤ 300 chars), `avatar_url text null`
  - `is_private boolean not null default false`
  - `country_code char(2) not null default 'US'`
  - `is_founding_member boolean not null default false`
  - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
- Produces table `public.reserved_usernames(name citext primary key)`, seeded with: admin, administrator, api, app, help, support, settings, login, logout, signup, signin, about, terms, privacy, search, explore, home, feed, lists, list, films, film, movies, movie, shows, show, tv, people, person, user, users, me, moderator, mod, staff, official, screenbuff, null, undefined.
- Produces trigger `on_auth_user_created` → inserts a `profiles` row with `username = null`.
- Produces RPC `public.claim_username(desired text) returns profiles`: lowercases the input, checks the pattern and the reserved list, then sets the caller's username. It raises errors with these exact codes in the message: `username_invalid`, `username_reserved`, `username_taken`.
- Produces RPC `public.delete_my_account() returns void`: `security definer`, deletes `auth.users` where `id = auth.uid()` (the profile cascades).
- RLS: `select` allowed to everyone (anon and authenticated). `update` allowed only where `id = auth.uid()`, and `username` can't be changed through `update`; it changes only via `claim_username`. No `insert` or `delete` policies; only the trigger and the RPC can do those.
- Generated types: `pnpm db:types` writes `packages/db/src/database.types.ts`.

- [ ] **Step 1: Write pgTAP tests** (each as one `ok`/`throws_ok` block):
  - `profile_created_on_signup`: inserting into `auth.users` creates a profile with a null username
  - `claim_username_lowercases`: `claim_username('TylerB')` → username `tylerb`
  - `profiles_username_case_insensitive`: after user A claims `tylerb`, user B claiming `TYLERB` throws `username_taken`
  - `claim_username_rejects_reserved`: `'Admin'` → `username_reserved`
  - `claim_username_rejects_invalid`: `'ab'`, `'has space'`, `'emoji😀'`, and a 21-character name each → `username_invalid`
  - `profiles_rls_update_others_denied`: as user A, `update profiles set bio='x' where id = B` affects 0 rows
  - `profiles_public_read`: the anon role can select a profile with `is_private = true`. Only basic profile fields exist in this piece, and private-content rules come in piece 3.
  - `delete_my_account_removes_everything`: after user A calls it, there's no `auth.users` row and no profile row for A, and user B can now claim A's old username
- [ ] **Step 2: Run `supabase start` then `supabase test db`.** Expected: FAIL (tables missing).
- [ ] **Step 3: Write the migration** with the tables, trigger, RPCs, RLS and an `updated_at` trigger. Also `revoke execute on function public.rls_auto_enable() from anon, authenticated` (Supabase created this helper in `screenbuff-prod`, and its security check flags it as callable by the public). Write `seed.sql` with two test users (`alice@example.test`, `bob@example.test`).
- [ ] **Step 4: Run `supabase db reset && supabase test db`.** Expected: all pass. Then run `pnpm db:types`.
- [ ] **Step 5: Commit** `feat(db): profiles, usernames, account deletion with RLS`

### Task 4: Shared data package

**Files:**
- Create: `packages/db/package.json`, `packages/db/src/client.ts`, `packages/db/src/username.ts`, `packages/db/src/profile.ts`, `packages/db/src/index.ts`
- Test: `packages/db/src/username.test.ts`, `packages/db/src/profile.integration.test.ts` (runs against the local Supabase)

**Interfaces:**
- Consumes: the `Database` types from Task 3 and `PublicEnv` from Task 2.
- Produces:
  - `type ScreenbuffClient = SupabaseClient<Database>`
  - `createScreenbuffClient(env: PublicEnv, options?: { storage?: SupportedStorage }): ScreenbuffClient`. Mobile passes secure storage; web uses `@supabase/ssr` helpers in its own app.
  - `validateUsername(input: string): { ok: true; value: string } | { ok: false; reason: "too_short" | "too_long" | "bad_characters" | "reserved" }`. This is the same rule as the database, run client-side for instant feedback. The reserved list is exported as `RESERVED_USERNAMES` and must match the seed in Task 3.
  - `type UsernameReason = "too_short" | "too_long" | "bad_characters" | "reserved" | "taken"`
  - `usernameErrorCopy(reason: UsernameReason): string` maps reasons to friendly copy, for example `taken` → "Someone already has that one. Try another?"
  - `getMyProfile(client): Promise<Profile | null>`, `claimUsername(client, desired): Promise<Profile>` (throws `UsernameError { reason: UsernameReason }`), and `deleteMyAccount(client): Promise<void>`.
  - `routeFor(state: { signedIn: boolean; hasUsername: boolean }, path: string): string | null` in `packages/db/src/gate.ts` (rules and tests are defined in Task 6, and both apps use it).

- [ ] **Step 1: Write failing tests**
  - unit: `validateUsername("TylerB")` → `{ ok: true, value: "tylerb" }`; `"ab"` → `too_short`; 21 characters → `too_long`; `"a b"` → `bad_characters`; `"Admin"` → `reserved`
  - unit: `RESERVED_USERNAMES` equals the list in the `reserved_usernames` insert in the Task 3 migration (the test reads the SQL file and compares, so the two lists can't drift apart)
  - integration: a signed-in seed user `claimUsername("alice_1")` returns a profile with that username; a second user claiming `"ALICE_1"` rejects with `reason: "taken"`
- [ ] **Step 2: Run `pnpm --filter @screenbuff/db test`.** Expected: FAIL.
- [ ] **Step 3: Implement the files.** Map Postgres error messages containing `username_taken`/`username_reserved`/`username_invalid` to `UsernameError`.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): shared typed client and username helpers`

### Task 5: Shared UI package built from the Claude Design system

**Source of truth:** `docs/design/system/`. Read `readme.md` first (voice, color, type, tilt, radius and motion rules). Tokens come from `tokens/colors.css`, `tokens/typography.css` and `tokens/spacing.css`; component specs from `components/core/Button.*` and `components/core/Input.*`. The design files still say "Marquee"; the app name comes only from `APP_NAME`.

**Files:**
- Create: `packages/ui/package.json`, `packages/ui/src/tokens.ts`, `packages/ui/src/contrast.ts`, `packages/ui/src/tamagui.config.ts`, `packages/ui/src/fonts.ts`, `packages/ui/src/components/{Button,TextField,Screen,Heading,Body,Wordmark}.tsx`, `packages/ui/src/index.ts`
- Test: `packages/ui/src/contrast.test.ts`, `packages/ui/src/tokens.test.ts`

**Interfaces:**
- Produces:
  - `tokens.ts` exports `themes: { dark: ThemeColors; light: ThemeColors }`, with every color variable from `tokens/colors.css` in camelCase (`bg`, `surface1`–`surface3`, `border`, `borderStrong`, `text`, `textSoft`, `textMuted`, `accent`, `accentHover`, `accentPress`, `onAccent`, `accentSoft`, `sticker`, `onSticker`, `rating`, `ratingEmpty`, `success`, `warning`, `danger`, `onDanger`, `scrim`, `spoilerVeil`, `posterProtect`), with values copied exactly. It also exports `space`, `radius`, `fontSize`, `lineHeight`, `duration` and `easing` from `spacing.css`/`typography.css` (px values as numbers). Dark is the default theme.
  - `fonts.ts` exports `fontFamilies = { fat: "Bagel Fat One", display: "Gabarito", ui: "Figtree", review: "Newsreader", mono: "JetBrains Mono" }`. Web loads them with `next/font/google`; mobile with the `@expo-google-fonts/*` packages.
  - `contrastRatio(fg: string, bg: string): number` (WCAG 2.x relative luminance, for 6-digit hex)
  - A Tamagui config built from these tokens, plus these components (every one sets `accessibilityRole` and `accessibilityLabel`):
    - `Button`: `label`, `onPress`, `variant: "primary" | "secondary" | "ghost"`, `loading?`, `disabled?`; min height 44, radius 12, Figtree semibold; primary uses `accent`/`onAccent`
    - `TextField`: `label`, `value`, `onChangeText`, `error?`, `keyboardType?`, `autoComplete?`; 1px `border` hairline, radius 12
    - `Screen`, `Heading` (Gabarito, -0.02em), `Body` (Figtree 15/1.5)
    - `Wordmark`: renders `APP_NAME` lowercase in Bagel Fat One, rotated -3deg, `accent` color

- [ ] **Step 1: Write failing tests**
  - `contrastRatio("#000000", "#ffffff")` ≈ 21 (to 1 decimal); same color → 1
  - for both `dark` and `light`: `text`, `textSoft` and `textMuted` on `bg` and on `surface1` are each ≥ 4.5; `onAccent` on `accent` ≥ 4.5; `onSticker` on `sticker` ≥ 4.5; `onDanger` on `danger` ≥ 4.5. Any pair that fails gets reported back to Tyler as a design question. Don't change a design color without asking.
  - `themes.dark.bg === "#171615"` and `themes.light.accent === "#4458D6"` (spot-checks that values were copied, not invented)
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement** the tokens, fonts, contrast function, Tamagui config and components.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): shared Tamagui theme from the design system, base components`

### Task 6: Web app with sign-in, onboarding, Home and account deletion

**Files:**
- Create: `apps/web` (Next.js App Router with Tamagui's Next plugin)
  - `app/layout.tsx`, `app/page.tsx` (signed-out landing: `APP_NAME`, tagline, "Get started")
  - `app/sign-in/page.tsx`: an email field, then "Send me a code", then a 6-digit code field. Google and Apple buttons appear only when their flags are on.
  - `app/auth/callback/route.ts` (OAuth return)
  - `app/welcome/username/page.tsx` ("Pick your username")
  - `app/home/page.tsx` (placeholder: "Welcome, @username", a sign-out button)
  - `app/settings/account/page.tsx` ("Delete my account", with a confirm dialog that says it can't be undone)
  - `app/api/health/route.ts` returns `{ ok: true }`
  - `middleware.ts`: refreshes the session, plus the gate (below)
  - `lib/supabase/{server,browser}.ts` using `@supabase/ssr`
- Create: `packages/db/src/gate.ts`
- Test: `apps/web/e2e/auth.spec.ts`, `apps/web/e2e/health.spec.ts`, `packages/db/src/gate.test.ts`

**Interfaces:**
- Consumes: `@screenbuff/db` (`getMyProfile`, `claimUsername`, `deleteMyAccount`, `validateUsername`, `usernameErrorCopy`), `@screenbuff/ui`, `@screenbuff/config`.
- Produces: `routeFor` in `packages/db/src/gate.ts`, a pure redirect rule used by the web middleware and the mobile layout. Signed-out users on protected paths (`/home`, `/welcome/*`, `/settings/*`) go to `/sign-in`. Signed-in users without a username, on any path other than `/welcome/username` and `/auth/*`, go to `/welcome/username`. Signed-in users with a username on `/sign-in` or `/` go to `/home`. Otherwise `null`.

- [ ] **Step 1: Write failing tests**
  - unit `gate.test.ts`: one case per rule above, including `redirects-to-onboarding`: `{signedIn: true, hasUsername: false}` on `/home` → `/welcome/username`
  - e2e `health.spec.ts`: GET `/api/health` → 200 `{ ok: true }`
  - e2e `auth.spec.ts` (against the local Supabase; read the code from Mailpit's API at `http://127.0.0.1:54324`):
    - `email-code-signup`: enter a new email → get the code from Mailpit → enter it → land on `/welcome/username` → claim `e2e_<random>` → see "Welcome, @e2e_…" on `/home`
    - `wrong-code`: entering `000000` shows "That code didn't work. Check your email or send a new one." and the field stays editable
    - `username-taken`: claiming the seeded `alice` shows "Someone already has that one. Try another?"
    - `sign-out`: from Home → back at `/`, and `/home` redirects to `/sign-in`
    - `delete-account`: Settings → Delete → confirm → back at `/`; signing in again with the same email starts fresh at `/welcome/username`
- [ ] **Step 2: Run `pnpm --filter web test` and `pnpm --filter web e2e`.** Expected: FAIL.
- [ ] **Step 3: Implement** the pages, middleware and helpers. `generateMetadata` uses `APP_NAME` for titles.
- [ ] **Step 4: Run both commands again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): sign-in with email code, username onboarding, account deletion`

### Task 7: Mobile app with the same flow

**Files:**
- Create: `apps/mobile` (Expo Router, Tamagui)
  - `app/_layout.tsx` (an auth provider plus the gate, using `routeFor` from `@screenbuff/db`)
  - `app/index.tsx`, `app/sign-in.tsx`, `app/welcome/username.tsx`, `app/home.tsx`, `app/settings/account.tsx`
  - `lib/session-storage.ts`: wraps `expo-secure-store` and implements Supabase's `SupportedStorage`, with chunking for values over 2048 bytes
  - `app.config.ts`: name from `APP_NAME`, scheme `screenbuff`, bundle identifier and Android package `app.screenbuff` (from the screenbuff.app domain), `owner: "screenbuff"` (the Expo organization, so the app belongs to the business and not to a personal account; run `eas init` to create the EAS project under it)
  - `eas.json`: profiles `development`, `preview`, `production`
- Test: `apps/mobile/lib/session-storage.test.ts`, `apps/mobile/.maestro/{signup.yaml,wrong_code.yaml,onboarding_gate.yaml}`

**Interfaces:**
- Consumes: `routeFor` from `@screenbuff/db`, `createScreenbuffClient(env, { storage })`, and the UI components.
- Produces: nothing new for later tasks.

- [ ] **Step 1: Write failing tests**
  - `session-storage.test.ts` (mock `expo-secure-store`): a 5,000-character value round-trips intact; `removeItem` deletes every chunk
  - Maestro `signup.yaml`: the email → code → username → Home flow. The code is fetched from Mailpit by a small `scripts/get-code.js` that Maestro runs through `runScript`.
  - Maestro `wrong_code.yaml`: same copy as the web test
  - Maestro `onboarding_gate.yaml`: a user signed in without a username, relaunching the app, lands on "Pick your username" and not Home
- [ ] **Step 2: Run `pnpm --filter mobile test`.** Expected: FAIL. Maestro runs on an Android emulator. If Tyler's PC can't run one, these flows run in CI only (Task 9).
- [ ] **Step 3: Implement the screens.** Turn on Supabase `autoRefreshToken` and refresh the session when the app returns to the foreground (`AppState`).
- [ ] **Step 4: Run the unit tests (PASS) and `maestro test .maestro/` on an emulator (PASS).**
- [ ] **Step 5: Commit** `feat(mobile): sign-in, onboarding gate, account deletion`

### Task 8: Error tracking and analytics without personal data

**Files:**
- Create: `packages/analytics/src/index.ts`, `packages/analytics/src/scrub.ts`
- Modify: `apps/web` (Sentry Next.js SDK, PostHog provider), `apps/mobile` (`@sentry/react-native`, `posthog-react-native`)
- Test: `packages/analytics/src/scrub.test.ts`

**Interfaces:**
- Produces:
  - `scrub(props: Record<string, unknown>): Record<string, unknown>` removes keys named `email`, `phone`, `password`, `token`, `code` (case-insensitive) and any string value matching an email pattern, at any depth
  - `track(event: AnalyticsEvent, props?: Record<string, unknown>): void` always passes through `scrub`. `AnalyticsEvent` is a string union, starting with `"signed_up" | "signed_in" | "username_claimed" | "signed_out" | "account_deleted"`.
  - `identify(userId: string)`: Supabase user id only, never email
  - Sentry `beforeSend` in both apps runs `scrub` on `event.extra`, `event.contexts` and breadcrumbs data, and sets `sendDefaultPii: false`

- [ ] **Step 1: Write failing tests**: `scrub({ email: "a@b.com", plan: "free" })` → `{ plan: "free" }`; a nested `{ user: { Email: "x" } }` loses `Email`; `{ note: "contact me at a@b.com" }` → note removed; non-string values are kept
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement `scrub` and `track`/`identify`, then wire the five events into both apps' auth flows.** SDKs do nothing when their keys are absent, so local dev and tests need no keys.
  Sentry projects already exist (created 2026-11-23, org `screenbuff`): `screenbuff-web` (Next.js) and `screenbuff-mobile` (React Native). Read their DSNs with `sentry dsn list screenbuff/<project>` and set them as `NEXT_PUBLIC_SENTRY_DSN` (web) and `EXPO_PUBLIC_SENTRY_DSN` (mobile). Trace sample rate: `1.0` in development, `0.1` in production. Follow Sentry's manual setup pages, not `@sentry/wizard`. Source-map upload needs a `SENTRY_AUTH_TOKEN` build secret (never committed).
- [ ] **Step 4: Run tests.** Expected: PASS. Then run the web e2e suite again (still PASS).
- [ ] **Step 5: Commit** `feat: Sentry and PostHog with personal-data scrubbing`

### Task 9: CI and deploys

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/deploy-db.yml`, `.github/workflows/mobile-e2e.yml`, `docs/runbook.md`

**Interfaces:**
- Consumes: every earlier script (`lint`, `typecheck`, `test`, `supabase test db`, `web e2e`, Maestro).
- Produces: protected `main`, where a PR can merge only when `ci` is green.

- [ ] **Step 1: `ci.yml`** runs on every PR and push: install pnpm → `pnpm lint` → `pnpm typecheck` → `supabase start` → `supabase test db` → `pnpm test` (including the integration tests) → Playwright e2e against `next build && next start`.
- [ ] **Step 2: `mobile-e2e.yml`** runs on PRs touching `apps/mobile` or `packages/*`: an Android emulator (`reactivecircus/android-emulator-runner`), the local Supabase, and Maestro flows.
- [ ] **Step 3: `deploy-db.yml`** runs on push to `main` after CI passes: `supabase db push` to `screenbuff-prod`, using the `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` repo secrets.
- [ ] **Step 4: Configure the existing Vercel project** `screenbuff` (team `tb815s-projects`, id `prj_KS3x4wYOKoxvSpnZFxtFMdou7wt3`, already linked to `TB815/screenbuff`, default address `screenbuff.vercel.app`): set the root directory to `apps/web`, framework Next.js, Node `24.x`, and add the env vars for Production and Preview using the `NEXT_PUBLIC_*` names from `apps/web/.env.example` (not the unprefixed root `.env.example`). Never add `SUPABASE_SERVICE_ROLE_KEY`. Set `ENABLE_EXPERIMENTAL_COREPACK=1`. Turn on "require checks before production" for `ci`. Run `deploy-db` once before the first production deploy, and keep migrations backward-compatible (old code runs against the new schema during a deploy or rollback). Previews deploy on every PR and production on `main`.
- [ ] **Step 5: In `screenbuff-prod`, set the auth settings:** email OTP length 6 and expiry 600 seconds (10 minutes), Site URL set to the Vercel production URL, redirect URLs for Vercel previews and `screenbuff://`. Google and Apple stay disabled until configured. Hosted email: Supabase's built-in sender only mails the project team and a few per hour, and the hosted templates contain links, not codes, so set up custom SMTP (Resend), paste `supabase/templates/sign_in_code.html` into **both** hosted templates ("Confirm signup" and "Magic Link") with the subject `Your sign-in code`, and check the hosted email rate limits. Privacy: in both Sentry projects turn on "Prevent storing of IP addresses" and server-side data scrubbing; in PostHog turn on "Discard client IP data". Before going public, `ci` and `mobile-e2e` must have run green once. The full list is the "Going live checklist" in `docs/runbook.md`.
- [ ] **Step 6: Verify:** open a throwaway PR. CI is green and the Vercel preview loads `/api/health` → `{ ok: true }`. Merge it, then confirm that production signup with a real email works end to end, and that Sentry shows a test error from `/api/debug-sentry` (remove that route afterward).
- [ ] **Step 7: Write `docs/runbook.md`** in plain English: how to roll back the web app (Vercel "Promote previous deployment"), where errors show up (Sentry), how a database change ships, and what to do if CI is red.
- [ ] **Step 8: Commit** `ci: tests on every PR, automatic web and database deploys`

---

## Done means

- Tyler can sign up on the live website and on his phone, pick a username, sign out, and delete his account.
- Every PR runs the database, unit, web and mobile tests automatically, and nothing reaches `main` while they're red.
- Swapping in the real design means replacing `packages/ui/src/tokens.ts` (and fonts), and the contrast tests check it.
- Renaming the app means changing `packages/config/src/brand.ts`, plus bundle IDs and the domain.
