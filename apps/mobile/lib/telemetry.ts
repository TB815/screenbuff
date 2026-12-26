import {
  scrubAnalyticsEvent,
  scrubBreadcrumb,
  scrubErrorEvent,
  setAnalyticsSink,
} from "@screenbuff/analytics";
import * as Sentry from "@sentry/react-native";
import PostHog from "posthog-react-native";
import { publicEnv } from "./env";

const POSTHOG_HOST = "https://us.i.posthog.com";

let started = false;

/**
 * Sends an error the app caught itself to Sentry, cleaned by beforeSend below like any other. Does
 * nothing until startTelemetry has started Sentry. Never add an email, code or token to it.
 */
export function reportUnexpected(error: unknown): void {
  Sentry.captureException(error);
}

/**
 * Starts error reporting (Sentry) and analytics (PostHog), each only when its key is set.
 * With no keys (local development, tests) nothing starts and nothing is sent.
 */
export function startTelemetry(): void {
  if (started) return;
  started = true;
  const env = publicEnv();

  if (env.SENTRY_DSN) {
    Sentry.init({
      dsn: env.SENTRY_DSN,
      // Everything in development, one in ten in production.
      tracesSampleRate: __DEV__ ? 1.0 : 0.1,
      // Never attach IP addresses or the signed-in person's details automatically.
      sendDefaultPii: false,
      beforeSend: (event) => scrubErrorEvent(event),
      beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
      beforeSendTransaction: (event) => scrubErrorEvent(event),
    });
  }

  if (env.POSTHOG_KEY) {
    const posthog = new PostHog(env.POSTHOG_KEY, {
      host: POSTHOG_HOST,
      // Only the events we name; no screen recording.
      enableSessionReplay: false,
      captureAppLifecycleEvents: false,
      // Every event has email addresses redacted and ?query / #hash removed from links. Keys are
      // kept here (PostHog needs its own `token`); our track() calls already drop keys like
      // token or code before they get this far.
      before_send: (event) => (event ? scrubAnalyticsEvent(event) : event),
    });
    setAnalyticsSink({
      capture: (event, props) =>
        posthog.capture(event, props as Parameters<typeof posthog.capture>[1]),
      identify: (userId) => posthog.identify(userId),
      reset: () => posthog.reset(),
    });
  }
}
