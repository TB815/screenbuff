import { routeFor } from "@screenbuff/db";

export interface ProxyLookup {
  /** The signed-in person, or null when nobody is signed in. */
  user: { id: string } | null;
  /** The profiles lookup for that person (only made when someone is signed in). */
  profile?: {
    data: { username: string | null; onboarded_at: string | null } | null;
    error: unknown;
  };
  /** Whether that person still has to agree to the terms (needs_to_agree). */
  agreement?: { data: boolean | null; error: unknown };
}

/** Where proxy.ts should send this visitor, or null to let them through. */
export function proxyDestination(lookup: ProxyLookup, path: string): string | null {
  // If we couldn't read the profile (database hiccup), we don't know whether they have a
  // username, so don't redirect: the page itself decides (Home shows "can't connect").
  // Otherwise someone with a username could be sent to pick a new one.
  if (lookup.user && lookup.profile?.error) return null;
  // Can't tell whether they have agreed: let them look around (the database refuses their posts until
  // they have), and don't take them off the join step.
  if (lookup.agreement?.error && path === "/welcome/start") return null;
  const needsAgreement = lookup.agreement?.data === true;
  const hasUsername = !!lookup.profile?.data?.username;
  // Finished or skipped setup (/welcome/favorites, then /welcome/services).
  const hasOnboarded = !!lookup.profile?.data?.onboarded_at;
  return routeFor({ signedIn: !!lookup.user, hasUsername, hasOnboarded, needsAgreement }, path);
}
