import { routeFor, type GateState } from "@screenbuff/db";

// Screens only the app has, which also need you signed in: the Profile tab (the web uses
// /u/[username] for your own profile too) and the Top 5 editor (a dialog on the web).
// /notifications and /lists (list creation) are also in the shared web rules; they are repeated
// here so the app never depends on that.
const APP_ONLY_PROTECTED = ["/profile", "/top5", "/notifications", "/lists"];

/**
 * Where the app should send someone on `path` instead, or null to let them stay. The same rules
 * as the web (routeFor), plus the app's own screens that need you signed in.
 */
export function appRouteFor(state: GateState, path: string): string | null {
  if (!state.signedIn && APP_ONLY_PROTECTED.some((p) => path === p || path.startsWith(`${p}/`))) {
    return "/sign-in";
  }
  return routeFor(state, path);
}
