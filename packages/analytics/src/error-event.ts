import { scrub } from "./scrub";

// Just the parts of a Sentry event and breadcrumb we touch, so this package needs no Sentry SDK.
interface ErrorEventLike {
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  breadcrumbs?: BreadcrumbLike[];
  user?: Record<string, unknown>;
  request?: { cookies?: unknown; headers?: unknown; [key: string]: unknown };
}

interface BreadcrumbLike {
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

/** For Sentry's beforeBreadcrumb: scrubs the breadcrumb's data. */
export function scrubBreadcrumb<T extends BreadcrumbLike>(breadcrumb: T): T {
  return breadcrumb.data ? { ...breadcrumb, data: scrub(breadcrumb.data) } : breadcrumb;
}

/**
 * For Sentry's beforeSend: scrubs extra, contexts and breadcrumbs, drops the user's email and
 * IP address (the user id stays) and drops cookies and headers from the request.
 */
export function scrubErrorEvent<T extends ErrorEventLike>(event: T): T {
  const clean: T = { ...event };
  if (event.extra) clean.extra = scrub(event.extra);
  if (event.contexts) clean.contexts = scrub(event.contexts);
  if (event.breadcrumbs) clean.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  if (event.user) {
    const user = { ...event.user };
    delete user.email;
    delete user.ip_address;
    clean.user = user;
  }
  if (event.request) {
    const request = { ...event.request };
    delete request.cookies;
    delete request.headers;
    clean.request = request;
  }
  return clean;
}
