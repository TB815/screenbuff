// Edit profile: name and bio checks, and the 30-day username rule in words.
// The database enforces all of this (supabase/migrations/20261214000000_profile_editing.sql);
// these give instant feedback and the dates the screens show.

export const USERNAME_COOLDOWN_DAYS = 30;
const DISPLAY_NAME_MAX = 50;
const BIO_MAX = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the username can next change, or null when it can change now. */
export function usernameNextChangeAt(
  changedAt: string | null,
  now: Date = new Date(),
): Date | null {
  if (!changedAt) return null;
  const next = new Date(new Date(changedAt).getTime() + USERNAME_COOLDOWN_DAYS * DAY_MS);
  return next.getTime() > now.getTime() ? next : null;
}

function monthDay(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
}

/** The hint under a locked username field. */
export function usernameLockedCopy(next: Date): string {
  return `You can change it again on ${monthDay(next)}.`;
}

/** The error when the database refuses a change inside the 30 days. */
export function usernameCooldownErrorCopy(next: Date): string {
  return `You can change your username again on ${monthDay(next)}.`;
}

export type ProfileDetails = { display_name: string | null; bio: string | null };

export type ProfileDetailsCheck =
  | { ok: true; value: ProfileDetails }
  | { ok: false; field: "displayName" | "bio"; message: string };

// Postgres char_length counts code points, so an emoji is one character here too.
function length(text: string): number {
  return [...text].length;
}

/** Only what changed since `saved`: words that are waiting to be checked then keep their place. */
export function changedProfileDetails(
  details: ProfileDetails,
  saved: { displayName: string; bio: string },
): Partial<ProfileDetails> {
  return {
    ...((details.display_name ?? "") !== saved.displayName.trim()
      ? { display_name: details.display_name }
      : {}),
    ...((details.bio ?? "") !== saved.bio.trim() ? { bio: details.bio } : {}),
  };
}

/** Trims name and bio, turns empty into none, and checks the database's length limits. */
export function cleanProfileDetails(input: {
  displayName: string;
  bio: string;
}): ProfileDetailsCheck {
  const displayName = input.displayName.trim();
  const bio = input.bio.trim();
  if (length(displayName) > DISPLAY_NAME_MAX) {
    return { ok: false, field: "displayName", message: "Names can be up to 50 characters." };
  }
  if (length(bio) > BIO_MAX) {
    return { ok: false, field: "bio", message: "Bios can be up to 300 characters." };
  }
  return { ok: true, value: { display_name: displayName || null, bio: bio || null } };
}
