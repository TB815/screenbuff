import { routeFor } from "@screenbuff/db";

export interface ProxyLookup {
  /** The signed-in person, or null when nobody is signed in. */
  user: { id: string } | null;
  /** The profiles lookup for that person (only made when someone is signed in). */
  profile?: { data: { username: string | null } | null; error: unknown };
}

/** Where proxy.ts should send this visitor, or null to let them through. */
export function proxyDestination(lookup: ProxyLookup, path: string): string | null {
  // If we couldn't read the profile (database hiccup), we don't know whether they have a
  // username, so don't redirect: the page itself decides (Home shows "can't connect").
  // Otherwise someone with a username could be sent to pick a new one.
  if (lookup.user && lookup.profile?.error) return null;
  const hasUsername = !!lookup.profile?.data?.username;
  // Task 11 wires the real profiles.onboarded_at value once the /welcome/favorites and
  // /welcome/services pages exist; until then nobody is sent to setup.
  return routeFor({ signedIn: !!lookup.user, hasUsername, hasOnboarded: true }, path);
}
