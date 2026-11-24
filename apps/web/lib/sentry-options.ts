import { scrubBreadcrumb, scrubErrorEvent } from "@screenbuff/analytics";
import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

/**
 * Shared Sentry settings for the browser, the server and the edge runtime.
 * Returns undefined when no address is set, and then Sentry is never started at all.
 */
export function sentryOptions() {
  // Written out in full so Next.js can copy the value into the browser code.
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;
  if (!dsn) return undefined;
  return {
    dsn,
    // Everything in development, one in ten in production.
    tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
    // Never attach IP addresses, cookies or the signed-in person's details automatically.
    sendDefaultPii: false,
    beforeSend: (event: ErrorEvent) => scrubErrorEvent(event),
    beforeSendTransaction: <T extends object>(event: T) => scrubErrorEvent(event),
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => scrubBreadcrumb(breadcrumb),
  };
}
