// Settings for the bot check at sign-in (Cloudflare Turnstile), shared by the sign-in page and
// /app-check.

/** Cloudflare's script. It must be loaded from this exact address, never copied or proxied. */
export const TURNSTILE_SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long to wait for Cloudflare before giving up. Doesn't count while the person has a box to tick. */
export const CHECK_WAIT_MS = 15_000;

export const CHECK_FAILED_COPY = "We couldn't check you're human. Try again.";

/**
 * The site key, or undefined when the bot check isn't in use. For the server only: pages pass it on.
 * It is looked up by name when a page is asked for, so Next.js doesn't freeze it into the build
 * (one build then works with and without it).
 */
export function turnstileSiteKey(
  source: Record<string, string | undefined> = process.env,
): string | undefined {
  const name = "NEXT_PUBLIC_TURNSTILE_SITE_KEY";
  return source[name]?.trim() || undefined;
}

/**
 * Cloudflare's 300xxx and 600xxx codes mean the check ran and wasn't passed. Every other code (a bad
 * key, a blocked frame, a time-out) means it couldn't run.
 */
export function checkWasRefused(code: unknown): boolean {
  return /^[36]\d{5}$/.test(String(code));
}
