import { scrubBreadcrumb, scrubErrorEvent, scrubSpan } from "@screenbuff/analytics";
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
    // Never attach IP addresses, cookies, request contents or the signed-in person's details
    // automatically. (Sentry 11 collects these unless told not to, and ignores the older
    // sendDefaultPii setting.)
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    beforeSend: (event: ErrorEvent) => scrubErrorEvent(event),
    // Page timings go out one step ("span") at a time, each cleaned by beforeSendSpan. (Sentry
    // ignores beforeSendTransaction when they're sent this way.)
    traceLifecycle: "stream" as const,
    beforeSendSpan: <T extends { name: string; attributes: object }>(span: T) => scrubSpan(span),
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => scrubBreadcrumb(breadcrumb),
  };
}
