# Supporter tier and feature board (piece 9) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public feature board ("Ideas") where everyone suggests and votes, and an optional website-only Stripe supporter membership (badge, More stats, early access), built in Stripe test mode with sales switched off.

**Architecture:** New tables and `security definer` SQL functions for ideas, votes, supporter status and More stats (pgTAP-tested). One new Edge Function `billing` (Stripe REST + webhook signature check) whose logic lives in `packages/catalog/src/handlers/billing.ts` with fakes, like `recs`. Shared helpers in `packages/db`, display pieces in `packages/ui`, screens on web and phone. The sales switch is a public setting in each app plus a server secret; the displayed price is a config value.

**Tech Stack:** Supabase Postgres + pgTAP, Deno Edge Functions, `packages/catalog` (vitest), `packages/db`, `packages/config`, Tamagui `packages/ui`, Next.js 16 web (Playwright), Expo Router phone (Maestro). Stripe REST API v1 via `fetch` (no SDK).

**Spec:** `docs/superpowers/specs/2026-12-17-supporters-and-ideas-design.md`

## Global Constraints

- New migrations: `supabase/migrations/20261218000000_supporters.sql` (Task 1), `20261218000001_ideas.sql` (Task 2), `20261218000002_idea_reports.sql` (Task 3). Additive and backward-compatible; any `create or replace` copies the LAST existing definition and only adds.
- No real money: Stripe test mode only; sales off by default everywhere.
- Secrets (GitHub → Supabase via `deploy-db`, all optional, warn when missing): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, `SUPPORTER_SALES` (`on` enables checkout). Public app settings: web `NEXT_PUBLIC_SUPPORTER_SALES`, phone `EXPO_PUBLIC_SUPPORTER_SALES` (`on` shows the button). Never log keys, signatures, customer ids or emails.
- Displayed prices: `SUPPORTER_PLANS` in `packages/config` = `{ monthly: { label: null }, yearly: { label: null } }` (null until Tyler sets prices); with a null label the plan isn't offered even when sales are on.
- The repo is public: no dollar amounts, revenue or strategy in code comments or docs.
- `packages/ui` must not import `packages/db`. CI builds the web app with no settings.
- Exact copy:
  - Board: page title `Ideas`; heading `Ideas for Screenbuff`; button `Suggest an idea`; tabs `Top`, `New`, `Planned`, `Shipped`; statuses `Under review`, `Planned`, `In progress`, `Shipped`, `Declined`; vote button labels `Vote for {Title}` / `Remove your vote for {Title}`; empty `No ideas here yet.`; form labels `Idea` (title) and `Details` (description); limits `Ideas can be up to 80 characters.` and `Details can be up to 1,000 characters.`; daily limit `You can suggest 3 ideas a day.`; idea author for team ideas `Screenbuff`.
  - Staff on an idea: `Set status`, `Merge into…`, `Remove idea`, `Undo`.
  - Supporter page title `Become a supporter`; promise `No ads, ever.`; off state `Supporter memberships open soon.`; buttons `Monthly`/`Yearly` (with the config label), `Become a supporter`, `Manage membership`; after checkout `Thanks for supporting Screenbuff!` / cancelled `No charge was made.`
  - Badge: the existing `Badge kind="supporter"` (heart, "Supporter").
  - More stats heading `More stats`, sections `Favorite decades`, `Countries`, `Languages`, `Rewatches`, `Year by year`, `You vs everyone`, `Busiest day`.
  - Settings: `Supporter` section with switch `Try new features early` (supporters only) and link `Manage membership`; non-supporters see the link `Become a supporter` only when sales are on.
  - Moderation tab panel lines `Supporters: {n}` and `Ideas under review: {n}`.
- Analytics (no titles, no names): `idea_suggested`, `idea_voted` (`{ on: boolean }`), `supporter_page_viewed`, `supporter_checkout_started` (`{ plan }`), `supporter_portal_opened`. Add to `packages/analytics` and the tracking plan.

## Review Focus

1. A forged or replayed Stripe webhook (bad signature, old timestamp, another account's customer) → rejected, no supporter change. (Task 4 tests.)
2. Sales off (switch or missing price) → no checkout session can be created even by calling the function directly. (Task 4 `sales_off_refuses_checkout`.)
3. Someone not a supporter calling `supporter_stats` or turning on early access → refused. (Task 1 tests.)
4. Vote counts can't be inflated: one vote per person per idea; merging keeps a person who voted for both counted once; removed ideas and blocked authors vanish from lists. (Task 2 tests.)
5. A subscription that ends, lapses or is refunded clears the badge; a past-due one keeps it until the period ends. (Task 1 + Task 4.)

---

### Task 1: Supporter database

**Files:** `supabase/migrations/20261218000000_supporters.sql`, `supabase/tests/supporters.test.sql`, seed addition, regenerated types.

**Produces:**
- `profiles.supporter boolean not null default false` (public like other profile columns), `profiles.early_access boolean not null default false`.
- `billing_customers(user_id uuid pk → profiles cascade, stripe_customer_id text unique not null)` and `billing_subscriptions(stripe_subscription_id text pk, user_id → profiles cascade, status text, price_id text, current_period_end timestamptz, cancel_at_period_end boolean, updated_at)`; RLS on, no grants.
- `billing_customer_for(p_user uuid) returns text` / `billing_set_customer(p_user uuid, p_customer text) returns void` / `billing_user_for_customer(p_customer text) returns uuid` (service role only).
- `billing_apply_subscription(p_subscription text, p_customer text, p_status text, p_price text, p_period_end timestamptz, p_cancel_at_period_end boolean) returns boolean` (service role): upserts by subscription id (ignores an update older than the stored `updated_at`? use Stripe event time `p_event_at timestamptz` as an extra last parameter and skip older events), then sets `profiles.supporter` = exists a subscription for that user with status in (`active`,`trialing`,`past_due`) and `current_period_end > now()`. Returns the new flag. Unknown customer → raises `unknown_customer`.
- `set_early_access(p_on boolean) returns void` (authenticated): raises `supporters_only` when turning on and not a supporter.
- `supporter_stats(p_year int default null) returns jsonb` (authenticated, caller only): raises `supporters_only` unless the caller is a supporter. Keys: `decades` (`[{decade:1990,count}]` by release year of logged titles), `countries` (`[{code,count}]` from `title_extras.origin_countries`, top 10), `languages` (`[{code,count}]` from `titles.original_language`, top 10), `rewatches` (`{count, titles:[{title_id,name,count}]}` top 5), `years` (`[{year, films, shows}]`), `vsEveryone` (`{mine, everyone, titles}`: your average rating vs the average of other people's ratings on the same titles, only titles with ≥1 other rating; nulls when none), `weekdays` (7 counts Monday first, by `watched_on`). Uses the same log scope as `profile_stats` for the year filter.
- `supporter_counts() returns jsonb` (staff only): `{ supporters, ideas_under_review }` (ideas count added by Task 2's `create or replace`; here return 0 for ideas).
- `export_my_data` gains `supporter` (`{ supporter, early_access }`), copying its latest definition (`20261215000000_recommendations.sql`).
- Seed: user `supporter@example.test`, username `seedsupporter`, `profiles.supporter = true`, onboarded, three logs with ratings on seed titles (so More stats has data).

- [ ] Step 1: failing pgTAP `supporters.test.sql`: `apply_sets_flag` (active → true; canceled → false; past_due with future period end → true; active with past period end → false); `older_event_ignored`; `unknown_customer_raises`; `service_only` (authenticated can't execute the billing_* functions; can't read the billing tables); `early_access_supporters_only`; `stats_supporters_only` and `stats_shape` (seeded logs → expected decades/years/weekdays; vsEveryone null with no other ratings); `stats_own_only` (no parameter accepts another user); `counts_staff_only`; `export_includes_supporter`.
- [ ] Step 2: run, watch fail. Step 3: migration. Step 4: db reset, pass, full suite, `pnpm db:types`. Step 5: commit `feat(db): supporter status, more stats, early access`.

### Task 2: Feature board database

**Files:** `supabase/migrations/20261218000001_ideas.sql`, `supabase/tests/ideas.test.sql`, types.

**Produces:**
- `ideas(id bigint identity pk, author_id uuid null → profiles on delete set null, title text check 1-80 chars after trim, body text null check ≤1000, status text default 'under_review' check in (under_review, planned, in_progress, shipped, declined), merged_into bigint null → ideas, removed_at timestamptz, created_at, updated_at)`; `idea_votes(user_id → profiles cascade, idea_id → ideas cascade, created_at, pk(user_id, idea_id))`. RLS: no direct writes; reads only through functions.
- `suggest_idea(p_title text, p_body text) returns bigint`: `assert_can_post(uid)`; trims; raises `idea_title_length`, `idea_body_length`, `links_not_allowed_yet` (new accounts, via `is_new_account` + `contains_link`), `daily_limit_reached` (3 per 24 h; staff exempt). The author's own vote is added.
- `vote_idea(p_idea bigint, p_on boolean) returns int` (new count): only on visible, non-merged ideas; idempotent.
- `list_ideas(p_tab text, p_limit int default 30, p_offset int default 0) returns table(id, title, body, status, votes int, voted boolean, author_username text, author_supporter boolean, created_at)` (anon + authenticated): `top` (votes desc, created desc; excludes shipped and declined), `new` (created desc; excludes shipped/declined), `planned` (planned + in_progress, votes desc), `shipped` (shipped, updated desc). Never removed or merged ideas; never ideas by someone the caller blocked or who blocked the caller (`blocks`); limit clamped 1-50. `author_username` null for team ideas.
- `get_idea(p_id bigint) returns jsonb` (same visibility; a merged idea returns `{merged_into}`).
- Staff only (`is_staff()`): `staff_set_idea_status(p_id, p_status)`, `staff_merge_idea(p_from, p_into)` (moves votes with `on conflict do nothing`, sets `merged_into`), `staff_remove_idea(p_id)`, `staff_restore_idea(p_id)`. Each writes a `moderation_actions` row only if that table's checks allow (otherwise skip; Task 3 handles reports).
- `supporter_counts()` re-created to fill `ideas_under_review`.
- Seed (in the migration, so production gets it): idea "Showtimes near me" — body "See what's playing at theaters near you, with times and ticket links." — author null.
- `export_my_data` gains `ideas` (own ideas: title, status, created_at) and `idea_votes` (titles voted for).

- [ ] Step 1: failing `ideas.test.sql`: `suggest_rules` (limited account refused, links for new accounts, lengths, 4th idea in a day refused, staff exempt, author auto-vote); `vote_once` (double vote counts once; unvote); `lists_and_tabs` (each tab's membership and order; limit clamp); `blocked_hidden` (both directions); `merge_counts_once` (person voted both → one vote on target; merged idea gone from lists; `get_idea` reports merged_into); `remove_restore`; `staff_only` (non-staff refused on all staff functions); `anon_can_read_not_write`; `seed_idea_present`; `export_includes_ideas`.
- [ ] Steps 2-5 as Task 1; commit `feat(db): feature board ideas and votes`.

### Task 3: Ideas in the moderation queue

**Files:** `supabase/migrations/20261218000002_idea_reports.sql`, `supabase/tests/idea_reports.test.sql`.

- `reports.target_kind` and `moderation_actions.target_kind` checks gain `'idea'`; `reports` gains `idea_id bigint null → ideas on delete cascade`; `moderation_actions` gains `idea_id`.
- Re-create `report_content` (latest: `20261212000000_audit_fixes.sql`), `mod_case`, `mod_act`, `mod_undo` (latest: `20261211000001_moderation.sql` unless a later migration redefines them — grep first) adding only the `'idea'` branches: snapshot `{title, body}`; removing sets `ideas.removed_at`; undo clears it. Strikes against the author work as for comments. Team ideas (no author) can be reported but strikes are skipped.
- [ ] Step 1: failing tests: report an idea → appears in `mod_queue`; `mod_act` remove hides it from `list_ideas`; undo restores; strike recorded for the author; duplicate report by the same person refused as for comments. Then the existing moderation test files must still pass unchanged.
- [ ] Steps 2-5; commit `feat(db): ideas in the moderation queue`.

### Task 4: Billing server code and the `billing` function

**Files:** `packages/catalog/src/handlers/billing.ts`, `packages/catalog/src/stripe.ts` (+ tests, fakes), export; `supabase/functions/billing/index.ts` + `deno.json`; `supabase/functions/_shared/billing-db.ts`; `supabase/config.toml` (`[functions.billing] verify_jwt = false`); `.github/workflows/deploy-db.yml` (copy the five Stripe/sales secrets when set; add `billing` to the deploy list).

**Produces:**
- `createStripe({ secretKey, fetch? })` with `createCustomer({ userId })`, `createCheckoutSession({ customer, price, successUrl, cancelUrl, userId })` (mode `subscription`, `client_reference_id`, metadata `user_id`), `createPortalSession({ customer, returnUrl })`; form-encoded POSTs to `https://api.stripe.com/v1/…` with `Authorization: Bearer`; errors as `StripeError(status, code)` without echoing the key.
- `verifyStripeSignature(payload: string, header: string, secret: string, nowSeconds: number, toleranceSeconds = 300): Promise<boolean>` — parses `t=` and all `v1=` entries, HMAC-SHA256 over `${t}.${payload}` with WebCrypto, constant-time compare, rejects outside tolerance.
- `handleBillingRequest(deps, input)`: user actions `checkout` (`plan: "monthly" | "yearly"`; refuses `sales_off` unless `SUPPORTER_SALES === "on"` and the price id is set; finds or creates the Stripe customer via `billing_customer_for`/`billing_set_customer`; returns `{ url }`) and `portal` (`no_customer` if none; returns `{ url }`); webhook path verifies the signature then handles `customer.subscription.created|updated|deleted` and `checkout.session.completed` (fetches nothing extra: uses the event's subscription object; for checkout.session.completed only links the customer to `client_reference_id` if not yet linked) by calling `billing_apply_subscription`. Unknown event types → 200 ignored. Success/cancel URLs: `${SITE_URL}/supporter?checkout=done|cancelled`.
- [ ] Step 1: failing tests: `signature_valid`, `signature_wrong_secret`, `signature_too_old`, `signature_multiple_v1`; `sales_off_refuses_checkout` (switch off; switch on but price missing); `checkout_creates_customer_once`; `portal_without_customer`; `webhook_applies_subscription` (status/period/cancel passed through); `webhook_forged_rejected` (no DB call); `webhook_unknown_type_ignored`; `stripe_error_hides_key`.
- [ ] Step 2-4; local check: function serves 401 without auth and 400 on a bad webhook signature (no Stripe account needed). Step 5 commit `feat(billing): Stripe checkout, billing page and webhook`.

### Task 5: Shared helpers, config and display pieces

**Files:** `packages/config` (`SUPPORTER_PLANS`), `packages/db/src/ideas.ts`, `supporter.ts` (+ tests), `packages/ui` components `IdeaRow`, `IdeaForm`, `MoreStats`, `SupporterPerks` (+ tests), analytics events + tracking plan.

- db helpers: `listIdeas`, `getIdea`, `suggestIdea` (maps errors to the exact copy), `voteIdea`, staff `setIdeaStatus`/`mergeIdea`/`removeIdea`/`restoreIdea`, `getSupporterStats`, `setEarlyAccess`, `getSupporterCounts`, `startCheckout(client, plan)` / `openBillingPortal(client)` (via `functions.invoke("billing")`, returning `{ url }` or a typed error), `supporterSalesOpen(flag: string | undefined)` (true only for `"on"` and a plan with a label), `ideaStatusLabel`, `IDEA_TABS`.
- ui: `IdeaRow` (vote button with exact labels and count, title, status chip, author + optional supporter badge), `IdeaForm` (counted fields, exact limits), `MoreStats` (the seven sections; empty sections hidden), `SupporterPerks` (perk list + "No ads, ever.").
- [ ] Failing unit tests for each helper's mapping and each component's exact text/labels; implement; run db/ui/analytics/config tests, typecheck, lint; commit `feat: ideas and supporter helpers and components`.

### Task 6: Website

**Files:** `apps/web/app/ideas/page.tsx` (+ view, `[id]` page), `apps/web/app/supporter/page.tsx` (+ view), Settings account section, profile Stats tab (More stats on own profile for supporters), badge wherever an author/profile name is shown (profile header, review cards, comments, board — add `supporter` to the shared profile columns those queries select), admin panel lines and staff idea controls, report action on ideas (existing report sheet with kind `idea`), nav link `Ideas`, `/supporter` + `/ideas` public in the gate; `apps/web/e2e/ideas.spec.ts`, `supporter.spec.ts`.

- [ ] Step 1 failing e2e: `ideas_board` (signed out reads the seeded idea, can't vote; signed in suggests one, it's on New with 1 vote; votes and unvotes; Top/Shipped tabs); `idea_limits` (4th idea in a day shows the limit copy); `staff_idea_controls` (tylerb-style staff seed account if one exists in seed — otherwise ledger a ruling and cover staff actions in pgTAP only); `supporter_page_sales_off` (shows "Supporter memberships open soon.", no button); `supporter_badge_and_stats` (sign in as `supporter@example.test`: badge on own profile; More stats visible on own Stats tab; another user doesn't see it; early access switch saves).
- [ ] Step 2 watch fail; Step 3 implement; Step 4 web unit/typecheck/lint + e2e `ideas supporter catalog recs lists` (2 workers; `supabase db reset` and edge runtime running first); Step 5 commit `feat(web): ideas board and supporter page`.

### Task 7: Phone

**Files:** `apps/mobile/app/ideas/index.tsx`, `ideas/[id].tsx`, `apps/mobile/app/settings/account.tsx` (Supporter section, "Ideas" link), profile Stats (More stats), badge in the same places as web, admin panel lines; "Become a supporter" opens `${SITE_URL}/supporter` with `Linking.openURL`; `.maestro/ideas.yaml`.

- [ ] Maestro flow: sign up, open Ideas from Account settings (use `common/open_account_settings.yaml`), see "Showtimes near me", vote (label changes to "Remove your vote for Showtimes near me"), suggest an idea and see it under New. Implement; typecheck/lint/test; commit `feat(mobile): ideas board and supporter perks`.

### Task 8: Docs

- Runbook "Supporters and ideas (piece 9)": what supporters get; how sales are switched on (the steps: Stripe account in live mode, prices, the five GitHub secrets, the two public app settings, the config labels, redeploy) — no amounts; how to manage ideas (statuses, merge, remove); what happens when a payment fails; where to see supporters. Launch checklist items. CLAUDE.md status. Tracking plan (if not done). Main spec "Money"/"Community feature board" lines point to this design (website-only Stripe; no RevenueCat).
- Commit `docs: supporters and ideas (piece 9)`.
