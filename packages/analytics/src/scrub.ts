// Removes personal data before anything is sent to error tracking or analytics.

// Keys that are sensitive whatever else they contain (any word of the key, singular or plural):
// token_hash, client_secret, set-cookie, code_verifier, jwt_payload, ...
const SENSITIVE_WORDS = new Set([
  "email",
  "phone",
  "password",
  "passwd",
  "token",
  "secret",
  "cookie",
  "verifier",
  "jwt",
  "credential",
]);
// Keys that are sensitive only when they are exactly this (the words run together).
const SENSITIVE_WHOLE_KEYS = new Set(["otp", "authorization", "code"]);
// Keys ending in this (words run together) hold API keys: api_key, x-api-key, xApiKey.
const API_KEY_SUFFIX = "apikey";
// A "code" after one of these words is a login code. Plain status_code or error_code stay.
const LOGIN_CODE_PREFIXES = new Set([
  "auth",
  "otp",
  "verification",
  "email",
  "login",
  "oauth",
  "pkce",
]);
// Query strings and fragments can carry codes and email addresses, so they never leave.
const QUERY_WORDS = new Set(["query", "fragment"]);
// An email ends in a dot and 2+ letters (.com, .co, .app), so release names such as
// app@1.2.3+4 and package paths such as .pnpm/@supabase+auth-js@2.80.0/ aren't emails.
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[a-z]{2,}\b/i;
const EMAIL_EVERYWHERE = /[^\s@"'<>(){}[\],;:/?&=#]+@[^\s@"'<>(){}[\],;:/?&=#]+\.[a-z]{2,}\b/gi;
// A web address followed by ?query or #fragment, inside any piece of text.
const URL_WITH_EXTRAS = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s?#"'<>]*)[?#][^\s"'<>]*/gi;
// One of our pages about a person, a list or a title, as a path or inside a full link
// (/u/dana, https://screenbuff.app/list/7-date-night, screenbuff://u/dana).
const PAGE_ADDRESS =
  /((?:^|[\s"'`(=,])\/+|\b[a-z][a-z0-9+.-]*:\/\/(?:[^\s/?#"'<>]*\/+)?)(u|list|review|movie|tv|person)\/+([^\s?#"'`<>)]+)/gi;
// What error reports note down about something clicked: a[aria-label="Dana, @dana"].
const SPOKEN_NAME = /\[(aria-label|alt|title)="[\s\S]*?"\]/g;
const MAX_DEPTH = 12;

/** Splits a key into lower-case words: "access_token", "accessToken", "http.query" all work. */
function wordsOf(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const hasWord = (key: string, words: Set<string>) => wordsOf(key).some((w) => words.has(w));

/** True for keys that hold secrets or personal data, such as email, access_token or auth_code. */
function isSensitiveKey(key: string): boolean {
  const words = wordsOf(key);
  const last = words[words.length - 1];
  const beforeLast = words[words.length - 2];
  const joined = words.join("");
  return (
    words.some((w) => SENSITIVE_WORDS.has(w) || SENSITIVE_WORDS.has(w.replace(/s$/, ""))) ||
    SENSITIVE_WHOLE_KEYS.has(joined) ||
    joined.endsWith(API_KEY_SUFFIX) ||
    (last === "code" && beforeLast !== undefined && LOGIN_CODE_PREFIXES.has(beforeLast))
  );
}
// Keys holding a link or a path (url.full, http.target, request_path): their ?query is dropped.
const URL_WORDS = new Set(["url", "href", "referrer", "uri", "target", "path", "pathname"]);
const isUrlKey = (key: string) =>
  key === "from" || key === "to" || wordsOf(key).some((w) => URL_WORDS.has(w));

/**
 * Page addresses without who or what they are about: /u/dana/followers becomes
 * /u/[username]/followers, and /list/7-date-night becomes /list/[id]. Usernames and list names
 * are in our addresses, and must not reach analytics or error reports.
 */
export function pagePattern(text: string): string {
  return text.replace(PAGE_ADDRESS, (_, before: string, kind: string, rest: string) => {
    const page = kind.toLowerCase();
    if (page !== "u") return `${before}${page}/[id]`;
    const people = /^[^/]+\/+(followers|following)\/*$/i.exec(rest)?.[1];
    return `${before}u/[username]${people ? `/${people.toLowerCase()}` : ""}`;
  });
}

/**
 * Replaces every email address in the text with "[email]", drops ?query / #fragment from links,
 * and takes usernames and list names out of page addresses and the names of things clicked.
 */
export function redactText(text: string): string {
  return pagePattern(
    text
      .replace(URL_WITH_EXTRAS, "$1")
      .replace(EMAIL_EVERYWHERE, "[email]")
      .replace(SPOKEN_NAME, "[$1]"),
  );
}

/** A link or path without its ?query and #fragment. */
export function stripQuery(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? "";
}

interface Options {
  /** Remove keys named after sensitive words (email, token, ...). */
  dropKeys: boolean;
  /** What to do with text that contains an email address. */
  emails: "drop" | "redact";
}

function walk(value: unknown, options: Options, seen: WeakSet<object>, depth: number): unknown {
  // Text starting with "/" is a path such as /auth/callback?code=x: its query goes too.
  if (typeof value === "string") {
    return redactText(value.startsWith("/") ? stripQuery(value) : value);
  }
  if (typeof value !== "object" || value === null) return value;
  if (value instanceof Date) return value;
  if (value instanceof Error) return redactText(value.message);
  if (seen.has(value)) return "[circular]";
  if (depth >= MAX_DEPTH) return "[too deep]";
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value
        .filter((item) => !(options.emails === "drop" && isEmailText(item)))
        .map((item) => walk(item, options, seen, depth + 1));
    }
    // Plain objects and class instances alike: copy what they hold, minus what is sensitive.
    const clean: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (hasWord(key, QUERY_WORDS)) continue;
      if (options.dropKeys && isSensitiveKey(key)) continue;
      if (options.emails === "drop" && isEmailText(inner)) continue;
      clean[key] =
        typeof inner === "string" && isUrlKey(key)
          ? redactText(stripQuery(inner))
          : walk(inner, options, seen, depth + 1);
    }
    return clean;
  } finally {
    seen.delete(value);
  }
}

function isEmailText(value: unknown): boolean {
  return typeof value === "string" && EMAIL_PATTERN.test(value);
}

/**
 * A copy of `props` without keys that hold personal data or secrets (email, phone, password,
 * token, secret, cookie, API keys, login codes; any capital letters, e.g. email_address,
 * accessToken, x-api-key), without any text value that contains
 * an email address, at any depth. Dates are kept; circular references can't cause a crash.
 */
export function scrub(props: Record<string, unknown>): Record<string, unknown> {
  return walk(props, { dropKeys: true, emails: "drop" }, new WeakSet(), 0) as Record<
    string,
    unknown
  >;
}

/**
 * Like scrub, but keeps the field and replaces email addresses inside text with "[email]".
 * Used for error reports and analytics events, where fields must stay in place.
 */
export function redact<T>(value: T, dropKeys = false): T {
  return walk(value, { dropKeys, emails: "redact" }, new WeakSet(), 0) as T;
}
