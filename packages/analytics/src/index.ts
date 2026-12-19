import { scrub } from "./scrub";

export { scrub } from "./scrub";
export { scrubAnalyticsEvent, scrubBreadcrumb, scrubErrorEvent, scrubSpan } from "./error-event";

/**
 * Every moment Screenbuff counts. docs/analytics/tracking-plan.md explains each one in plain
 * English and lists its details; change both together. PostHog dashboards use these names.
 */
export type AnalyticsEvent =
  // Accounts (live)
  | "signed_up"
  | "signed_in"
  | "username_claimed"
  | "username_changed"
  | "profile_edited"
  | "signed_out"
  | "account_deleted"
  // First-time setup (piece 2)
  | "favorites_picked"
  | "services_picked"
  | "onboarding_completed"
  // Finding and logging (piece 2)
  | "title_searched"
  | "title_viewed"
  | "title_logged"
  | "top5_saved"
  | "review_liked"
  // Lists and friends (piece 3)
  | "list_created"
  | "watchlist_added"
  | "user_followed"
  | "comment_posted"
  // Bringing history over (piece 4)
  | "import_started"
  | "import_completed"
  | "data_exported"
  // Safety (piece 5)
  | "report_sent"
  | "user_blocked"
  | "user_muted"
  | "muted_word_added"
  | "comment_hidden"
  | "mod_action"
  // Recommendations (piece 6)
  | "pick_tapped"
  | "pick_dismissed"
  | "pick_undone"
  | "bolder_opened"
  | "watchlist_filtered"
  // Sharing and Wrapped (piece 7)
  | "stats_viewed"
  | "wrapped_opened"
  | "wrapped_slide_shared"
  | "share_card_created"
  // Watching (piece 8)
  | "streaming_link_opened"
  | "ticket_link_opened"
  // Supporters and feature board (piece 9)
  | "idea_suggested"
  | "idea_voted"
  | "supporter_page_viewed"
  | "supporter_checkout_started"
  | "supporter_portal_opened";

/** What an app plugs in once its analytics SDK (PostHog) has started. */
export interface AnalyticsSink {
  capture(event: string, props: Record<string, unknown>): void;
  identify(userId: string): void;
  reset(): void;
}

// No sink means analytics is off (no key, tests, CI): every call below does nothing.
let sink: AnalyticsSink | undefined;

/** Plugs in (or, with undefined, removes) the analytics SDK. */
export function setAnalyticsSink(next: AnalyticsSink | undefined): void {
  sink = next;
}

/** Records an event. Safe to call at any time; properties are always scrubbed first. */
export function track(event: AnalyticsEvent, props: Record<string, unknown> = {}): void {
  sink?.capture(event, scrub(props));
}

/** Links later events to a person by their Supabase user id. Never pass an email. */
export function identify(userId: string): void {
  sink?.identify(userId);
}

/** Forgets the person on this device (sign-out, account deletion). */
export function resetAnalytics(): void {
  sink?.reset();
}
