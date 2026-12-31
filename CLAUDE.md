# Screenbuff

Movie & TV social logging app, a Letterboxd competitor. Owner: Tyler Brown.
Name chosen 2026-11-19 (working name was "Marquee"); see the private naming notes (`G:\Screenbuff-private\naming.md`, outside the repo).

- **Design spec (approved 2026-11-10):** `docs/superpowers/specs/2026-11-10-marquee-design.md`
- **Claude Design brief:** `docs/design/claude-design-brief.md`
- **Design system (done 2026-11-23, used by `packages/ui`):** `docs/design/system/`
- **Naming decision, domains, handles:** the private naming notes (`G:\Screenbuff-private\naming.md`, outside the repo)
- Tyler has no coding experience and relies on Claude for all code. Explain choices in plain language.
- Target launch: March 2027 (around the Oscars), US-only.

## Status
- Foundation (piece 1) is done and live at https://screenbuff.vercel.app.
- Logging core (piece 2) is done and live. Its plan: `docs/superpowers/plans/2026-11-25-logging-core.md`.
- Lists & social (piece 3) is done and live (two-account live check waits for real sign-up emails; see `docs/runbook.md`). Its plan: `docs/superpowers/plans/2026-11-26-lists-and-social.md`.
- Import & export (piece 4) is done and live (2026-12-10). Its plan: `docs/superpowers/plans/2026-12-09-import-export.md`. Its hands-on checks (big import, real Letterboxd/IMDb/Trakt files, phone) wait for the full app test before launch: step 6 of the going-live checklist in `docs/runbook.md`.
- Safety tools (piece 5 part 1) are done and live (2026-12-11; PRs #18, #20, #19). Moderator account: tylerb. Its plan: `docs/superpowers/plans/2026-12-10-safety-tools.md`. Part 2 (automatic checks: OpenAI/Anthropic screening, spoiler blurring, review-bomb alerts, Turnstile) is done and live (2026-12-30; PR #31) with everything switched off. Design: `docs/superpowers/specs/2026-12-19-automatic-checks-design.md`. Plan: `docs/superpowers/plans/2026-12-19-automatic-checks.md`. Switching it on: "Automatic checks (piece 5, part 2)" in `docs/runbook.md`.
- Stats, Wrapped, share cards and SEO (piece 7) is done and live (2026-12-12; PRs #22, #23). Its plan: `docs/superpowers/plans/2026-12-12-stats-wrapped-sharing-seo.md`. Its hands-on checks (real phones, link previews) are in step 6 of the going-live checklist in `docs/runbook.md`; turning on search engines is step 9.
- Edit profile and username changes (a gap from the original plan) are done and live (#25). Plan: `docs/superpowers/plans/2026-12-12-profile-editing.md`. Profile pictures still need automatic image checks, which aren't built (piece 5 part 2 leaves them out).
- Recommendations (piece 6) is done and live (2026-12-14; PRs #27, #28). Design: `docs/superpowers/specs/2026-12-12-recommendations-design.md`. Plan: `docs/superpowers/plans/2026-12-13-recommendations.md`. The OpenAI key is already saved in GitHub (secret `OPENAI_API_KEY`). Runbook section: "Recommendations (piece 6)".
- Launch test checklist (go through together near launch): `docs/launch-test-checklist.md`.
- Where to watch (piece 8) is done and live (2026-12-17; PR #29): labels on every title page, "My streaming services" in Settings, and the watchlist's "On my services" filter. Design: `docs/superpowers/specs/2026-12-16-where-to-watch-design.md`. Plan: `docs/superpowers/plans/2026-12-16-where-to-watch.md`. No showtimes or streaming-app buttons at launch (Tyler's decisions, 2026-12-14; see the private pricing notes).
- Supporters and ideas (piece 9) is done and live (2026-12-19; PR #30): the Ideas board (`/ideas`), and the supporter membership (badge, More stats, early access; Stripe on the website only) with sales switched off. Design: `docs/superpowers/specs/2026-12-17-supporters-and-ideas-design.md`. Plan: `docs/superpowers/plans/2026-12-17-supporters-and-ideas.md`. Opening sales: "Before you turn sales on" in `docs/runbook.md`. Never run against a real Stripe account yet.
- Join step (age 13+, terms, permission for outside AI checks) and legal pages: built, switched off. Design: `docs/superpowers/specs/2026-12-30-join-step-design.md`. Publishing and switching on: "Join step and legal pages" in `docs/runbook.md`. The drafts are in the private notes (`G:\Screenbuff-private\legal`), and need a lawyer first.
- Still to come: piece 10 (listed below). Business items are discussed together once the build is done.

## Next steps
1. Business items, which are still open:
   - Buy the screenbuff.app domain.
   - Set up the LLC and get a D-U-N-S number.
   - Get trademark clearance from an attorney before filing the LLC (see the private naming notes (`G:\Screenbuff-private\naming.md`, outside the repo)).
   - Pick a TMDB commercial plan before launch.
2. Pricing research for streaming data, showtimes and box office: done (2026-12-14), in the private pricing notes (`G:\Screenbuff-private\business\data-pricing-research.md`, outside the repo).
3. Write implementation plans one piece at a time (superpowers:writing-plans). Pieces left:
   0 Business/pricing ·
   10 Launch prep
