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
    // Page addresses lose their ?query and #hash, and every event is scrubbed of email addresses
    // and keys like token or code, whatever sent it (including automatic page views).
    before_send: (event) => (event ? scrubAnalyticsEvent(event) : event),
  });
  setAnalyticsSink({
    capture: (event, props) => posthog.capture(event, props),
    identify: (userId) => posthog.identify(userId),
    reset: () => posthog.reset(),
  });
}
