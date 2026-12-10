import { scrubAnalyticsEvent, setAnalyticsSink } from "@screenbuff/analytics";
import posthog from "posthog-js";

const POSTHOG_HOST = "https://us.i.posthog.com";

let started = false;

/** Starts PostHog once, in the browser. Does nothing without NEXT_PUBLIC_POSTHOG_KEY. */
export function startPostHog(): void {
  // Written out in full so Next.js can copy the value into the browser code.
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (started || !key) return;
  started = true;
  posthog.init(key, {
    api_host: POSTHOG_HOST,
    // Only the named events and page views: no automatic click capture and no screen recording,
    // so nothing typed on the sign-in form can be picked up.
    autocapture: false,
    disable_session_recording: true,
    // People without an id (not signed in) are counted but don't get a profile.
    person_profiles: "identified_only",
    // No feature-flag or settings requests: we use neither, and they send the first page's address
    // without going through before_send.
    advanced_disable_flags: true,
    // Every event, whatever sent it (including automatic page views), has email addresses
    // redacted, ?query / #hash removed from links, and page addresses turned into patterns such as
    // /u/[username]; page titles are dropped. Keys are kept here (PostHog needs its own
    // `token`); our track() calls already drop keys like token or code before they get this far.
    before_send: (event) => (event ? scrubAnalyticsEvent(event) : event),
  });
  setAnalyticsSink({
    capture: (event, props) => posthog.capture(event, props),
    identify: (userId) => posthog.identify(userId),
    reset: () => posthog.reset(),
  });
}
