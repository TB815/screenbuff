// Removes personal data before anything is sent to error tracking or analytics.

const SENSITIVE_KEYS = new Set(["email", "phone", "password", "token", "code"]);
const EMAIL_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;

const isEmailText = (value: unknown): boolean =>
  typeof value === "string" && EMAIL_PATTERN.test(value);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function scrubValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.filter((item) => !isEmailText(item)).map(scrubValue);
  }
  return isPlainObject(value) ? scrub(value) : value;
}

/**
 * A copy of `props` without keys named email, phone, password, token or code (any capital
 * letters), without any text value that contains an email address, at any depth.
 */
export function scrub(props: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase()) || isEmailText(value)) continue;
    clean[key] = scrubValue(value);
  }
  return clean;
}
