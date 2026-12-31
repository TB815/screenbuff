export interface GateState {
  signedIn: boolean;
  hasUsername: boolean;
  /** True once profiles.onboarded_at is set (the person finished or skipped setup). */
  hasOnboarded: boolean;
  /** Still has to go through the join step: age, terms, automatic checks (needsToAgree). */
  needsAgreement: boolean;
}

// Pages only signed-in people can see.
const PROTECTED = [
  "/home",
  "/welcome",
  "/settings",
  "/notifications",
  "/lists",
  "/admin",
  "/for-you",
];

// Open to everyone at every point of signing up: people have to be able to read what they agree to.
const ALWAYS_OPEN = ["/legal", "/guidelines", "/join-closed", "/auth"];
// Someone with an account who doesn't agree can still take their data and leave.
const WAYS_OUT = ["/settings/account", "/settings/export"];

// True when `path` is `prefix` itself or a page under it (so "/homework" is not under "/home").
function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/**
 * Where a person on `path` should be sent instead, or null to let them stay.
 * Shared by the web middleware and the mobile app layout so both follow the same rules:
 * - signed out, on a protected page: /sign-in
 * - legal pages, guidelines and /auth/*: everyone stays
 * - signed in, but hasn't agreed to the terms yet: /welcome/start
 * - signed in without a username, anywhere but onboarding or /auth/*: /welcome/username
 * - signed in with a username but not onboarded, anywhere but /welcome/* or /auth/*: /welcome/favorites
 * - signed in, onboarded, on /sign-in or /: /home
 */
export function routeFor(state: GateState, path: string): string | null {
  if (ALWAYS_OPEN.some((prefix) => isUnder(path, prefix))) return null;
  if (!state.signedIn) {
    return PROTECTED.some((prefix) => isUnder(path, prefix)) ? "/sign-in" : null;
  }
  if (state.needsAgreement) {
    const stay = path === "/welcome/start" || (state.hasUsername && WAYS_OUT.includes(path));
    return stay ? null : "/welcome/start";
  }
  if (!state.hasUsername) {
    return path === "/welcome/username" ? null : "/welcome/username";
  }
  if (!state.hasOnboarded) {
    const stay = isUnder(path, "/welcome") && path !== "/welcome/start";
    return stay ? null : "/welcome/favorites";
  }
  return ["/sign-in", "/", "/welcome/start"].includes(path) ? "/home" : null;
}
