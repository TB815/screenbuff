import { scrub } from "./scrub";

export { scrub } from "./scrub";
export { scrubAnalyticsEvent, scrubBreadcrumb, scrubErrorEvent } from "./error-event";

export type AnalyticsEvent =
  "signed_up" | "signed_in" | "username_claimed" | "signed_out" | "account_deleted";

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
