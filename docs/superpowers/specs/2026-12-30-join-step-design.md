# Join step and legal pages: design

Approved by Tyler on 2026-12-30.

## What and why

Before anyone signs up for real, Screenbuff has to ask people's age, get their agreement to the terms, get
permission to send posts to outside AI checks, and show its legal pages. Everything ships switched off.

## Decisions

- **Minimum age 13** (Tyler). The question asks for a month and year of birth and never says why or what the
  limit is. Everyone confirms what they picked, so a slip can't delete an account.
- **The birth date isn't saved.** We keep only that the person passed, when, and which version of the terms
  and privacy policy they agreed to.
- **Under 13:** the account, its email address and its ideas are deleted at once. On that device the question
  stays closed for a day, so it can't simply be answered again. A running membership is cancelled first.
- Someone whose 13th birthday is this month counts as 13 once the month is over (we don't ask for the day).
- **Two boxes, both needed:** the terms and guidelines (and having read the privacy policy); and sending posts to
  OpenAI and Anthropic to be checked.
- **Existing accounts see the screen once.** Until they agree they can still download their data, delete
  their account, and read the legal pages.
- **The database enforces it.** Without agreeing nobody can pick a first username, log, post or start an import,
  and nothing they wrote before is sent to OpenAI or Anthropic.
- **Legal pages live in the database**, as Markdown, one row per version. The website and the phone app show
  the newest. A page exists only once it is published, so drafts stay out of the public code, updates need no
  app release, and we can always show what someone agreed to. Text that still has `[[blanks]]` or a DRAFT
  mark is refused.

## Approaches considered

1. **Text in the database** (chosen): see above. Costs one small lookup per page.
2. Text in the code: simplest, but it would publish the drafts and tie phone users to old terms.
3. A page builder or legal service: another account and a cost.

## Pieces

- Database: `legal_pages`, `join_settings`, `join_agreements`; `join_agree()`, `needs_to_agree()`,
  `legal_publish()`, `legal_set_join()`.
- Shared rules: `routeFor` sends people who haven't agreed to `/welcome/start`.
- Website and phone: `/welcome/start` and `/legal/<page>`; links in the footer (web), sign-in and Settings (phone).
- `scripts/legal-sql.mjs` turns a folder of drafts into the SQL that publishes them.

## Not included

- Erasing PostHog records automatically: written steps in the runbook instead.
- Reading the phone's age signal from Apple or Google: decide with a lawyer before the phone apps launch.
