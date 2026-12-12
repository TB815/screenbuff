export type UsernameReason =
  "too_short" | "too_long" | "bad_characters" | "reserved" | "taken" | "cooldown";

export type UsernameCheck =
  | { ok: true; value: string }
  | { ok: false; reason: Exclude<UsernameReason, "taken" | "cooldown"> };

// Must match the `reserved_usernames` insert in supabase/migrations/20261123000000_profiles.sql.
// A unit test reads that file and fails if the two lists drift apart.
export const RESERVED_USERNAMES: readonly string[] = [
  "admin",
  "administrator",
  "api",
  "app",
  "help",
  "support",
  "settings",
  "login",
  "logout",
  "signup",
  "signin",
  "about",
  "terms",
  "privacy",
  "search",
  "explore",
  "home",
  "feed",
  "lists",
  "list",
  "films",
  "film",
  "movies",
  "movie",
  "shows",
  "show",
  "tv",
  "people",
  "person",
  "user",
  "users",
  "me",
  "moderator",
  "mod",
  "staff",
  "official",
  "screenbuff",
  "null",
  "undefined",
];

const MIN_LENGTH = 3;
const MAX_LENGTH = 20;

// Same rule as the database (3 to 20 of a-z, 0-9, underscore; case-insensitive), for instant feedback.
export function validateUsername(input: string): UsernameCheck {
  const value = input.toLowerCase();
  if (!/^[a-z0-9_]*$/.test(value)) return { ok: false, reason: "bad_characters" };
  if (value.length < MIN_LENGTH) return { ok: false, reason: "too_short" };
  if (value.length > MAX_LENGTH) return { ok: false, reason: "too_long" };
  if (RESERVED_USERNAMES.includes(value)) return { ok: false, reason: "reserved" };
  return { ok: true, value };
}

export function usernameErrorCopy(reason: UsernameReason): string {
  switch (reason) {
    case "too_short":
      return "Usernames need at least 3 characters.";
    case "too_long":
      return "Usernames can be up to 20 characters. Try a shorter one?";
    case "bad_characters":
      return "Use only letters, numbers and underscores.";
    case "reserved":
      return "That name is saved for us. Try another?";
    case "taken":
      return "Someone already has that one. Try another?";
    case "cooldown":
      // Screens show the exact date (usernameCooldownErrorCopy); this is the fallback.
      return "You can change your username once every 30 days.";
  }
}

export class UsernameError extends Error {
  readonly reason: UsernameReason;
  constructor(reason: UsernameReason) {
    super(`username_${reason}`);
    this.name = "UsernameError";
    this.reason = reason;
  }
}
