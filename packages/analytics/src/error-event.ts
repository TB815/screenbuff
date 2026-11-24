import { redact, stripQuery } from "./scrub";

// Sentry's event types are large and differ per SDK, so these helpers work on any object.
type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose | undefined =>
  typeof value === "object" && value !== null ? (value as Loose) : undefined;

/** For Sentry's beforeBreadcrumb: redacts the message and cleans the data. */
export function scrubBreadcrumb<T extends object>(breadcrumb: T): T {
  const clean = redact(breadcrumb) as Loose;
  if (clean.data !== undefined) clean.data = redact(clean.data, true);
  return clean as T;
}

function cleanSpans(spans: unknown): unknown {
  if (!Array.isArray(spans)) return spans;
  return spans.map((span: unknown) => {
    const item = asLoose(span);
    if (item?.data !== undefined) item.data = redact(item.data, true);
    return item ?? span;
  });
}

const KEPT_AS_IS = ["release", "dist", "environment", "sdk", "modules", "debug_meta"];

/**
 * For Sentry's beforeSend and beforeSendTransaction. Every piece of text anywhere in the event
 * has email addresses replaced with "[email]" and link query strings removed. Extra data,
 * contexts, tags and span data also lose keys such as email or token. The user keeps only
 * their id, and the request loses cookies, headers, body and query string.
 */
export function scrubErrorEvent<T extends object>(event: T): T {
  // Build and SDK details (release "app@1.0.0+1", package paths) hold nothing personal and
  // must arrive exactly as sent, so they skip the scrub.
  const original = event as Loose;
  const rest: Loose = { ...original };
  for (const key of KEPT_AS_IS) delete rest[key];
  const clean = redact(rest);
  for (const key of KEPT_AS_IS) if (key in original) clean[key] = original[key];
  for (const key of ["extra", "contexts", "tags"]) {
    if (clean[key] !== undefined) clean[key] = redact(clean[key], true);
  }
  if (Array.isArray(clean.breadcrumbs)) {
    clean.breadcrumbs = clean.breadcrumbs.map((crumb: unknown) =>
      typeof crumb === "object" && crumb !== null ? scrubBreadcrumb(crumb) : crumb,
    );
  }
  if ("spans" in clean) clean.spans = cleanSpans(clean.spans);
  const user = asLoose(clean.user);
  if (user) {
    delete user.email;
    delete user.ip_address;
    delete user.username;
  }
  const request = asLoose(clean.request);
  if (request) {
    for (const key of ["cookies", "headers", "data", "query_string"]) delete request[key];
    if (typeof request.url === "string") request.url = stripQuery(request.url);
  }
  return clean as T;
}

/** For PostHog's before_send (web and phone): cleans the event's properties. */
export function scrubAnalyticsEvent<T extends object>(event: T): T {
  const clean = { ...event } as Loose;
  // No key-name dropping here: PostHog's own properties include the project token, and our own
  // track() calls are already scrubbed. Emails are redacted and link query strings removed.
  for (const key of ["properties", "$set", "$set_once"]) {
    if (clean[key] !== undefined) clean[key] = redact(clean[key]);
  }
  return clean as T;
}
