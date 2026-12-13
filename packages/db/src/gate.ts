export interface GateState {
  signedIn: boolean;
  hasUsername: boolean;
  /** True once profiles.onboarded_at is set (the person finished or skipped setup). */
  hasOnboarded: boolean;
}

// Pages only signed-in people can see.
const PROTECTED = ["/home", "/welcome", "/settings", "/notifications", "/lists", "/admin", "/for-you"];

// True when `path` is `prefix` itself or a page under it (so "/homework" is not under "/home").
function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Where a person on `path` should be sent instead, or null to let them stay.
 * Shared by the web middleware and the mobile app layout so both follow the same rules:
 * - signed out, on a protected page: /sign-in
 * - signed in without a username, anywhere but onboarding or /auth/*: /welcome/username
 * - signed in with a username but not onboarded, anywhere but /welcome/* or /auth/*: /welcome/favorites
 * - signed in, onboarded, on /sign-in or /: /home
 */
export function routeFor(state: GateState, path: string): string | null {
  if (!state.signedIn) {
    return PROTECTED.some((prefix) => isUnder(path, prefix)) ? "/sign-in" : null;
  }
  if (!state.hasUsername) {
    return path === "/welcome/username" || isUnder(path, "/auth") ? null : "/welcome/username";
  }
  if (!state.hasOnboarded) {
    return isUnder(path, "/welcome") || isUnder(path, "/auth") ? null : "/welcome/favorites";
  }
  return path === "/sign-in" || path === "/" ? "/home" : null;
}
