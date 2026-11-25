import { routeFor, type GateState } from "@screenbuff/db";

// Screens only the app has (the web uses /u/[username] instead), which also need you signed in.
const APP_ONLY_PROTECTED = ["/profile"];

/**
 * Where the app should send someone on `path` instead, or null to let them stay. The same rules
 * as the web (routeFor), plus the app's own Profile tab, which needs you signed in.
 */
export function appRouteFor(state: GateState, path: string): string | null {
  if (!state.signedIn && APP_ONLY_PROTECTED.some((p) => path === p || path.startsWith(`${p}/`))) {
    return "/sign-in";
  }
  return routeFor(state, path);
}
