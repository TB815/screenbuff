export type AuthState =
  | { status: "loading" }
  // Signed in, but we couldn't load the profile (usually no connection).
  | { status: "offline" }
  | {
      status: "ready";
      signedIn: boolean;
      /** The signed-in person's id (null when signed out), e.g. to hide Like on your own reviews. */
      userId: string | null;
      username: string | null;
      /** True once setup is finished or skipped (profiles.onboarded_at is set). */
      onboarded: boolean;
      /** Still has to go through the join step (needsToAgree). */
      needsAgreement: boolean;
    };

export interface LoadedProfile {
  userId: string;
  username: string | null;
  onboarded: boolean;
  needsAgreement: boolean;
}

export interface AuthInputs {
  /** undefined until the saved session has been read; null when signed out. */
  userId: string | null | undefined;
  /** The last profile loaded, for whichever user it belongs to. */
  profile: LoadedProfile | undefined;
  /** The user whose profile last failed to load, if the latest try failed. */
  failedUserId: string | undefined;
  /** The session, or the profile, is taking too long. It is still used if it comes. */
  late?: boolean;
  /** A load since `profile` failed or was late, and none has answered yet: it may be old. */
  stale?: boolean;
}

/**
 * What the gate should act on. "ready" only once we really know: a failed profile load is
 * "offline", never "no username", so a signed-in person is never sent to onboarding or setup by mistake.
 */
export function authStateFrom({
  userId,
  profile,
  failedUserId,
  late = false,
  stale = false,
}: AuthInputs): AuthState {
  if (userId === undefined) return { status: late ? "offline" : "loading" };
  if (userId === null) {
    return {
      status: "ready",
      signedIn: false,
      userId: null,
      username: null,
      onboarded: false,
      needsAgreement: false,
    };
  }
  const stuck = late || failedUserId === userId;
  // Only trust a profile loaded for this same person. While they are still setting up it may be old
  // (they just agreed to the terms, or saved a username), so once a load has gone wrong, wait for an
  // answer, also while trying again: the old one would send them back a step.
  const setUp = !!profile?.username && profile.onboarded && !profile.needsAgreement;
  if (profile?.userId === userId && (setUp || (!stuck && !stale))) {
    return {
      status: "ready",
      signedIn: true,
      userId,
      username: profile.username,
      onboarded: profile.onboarded,
      needsAgreement: profile.needsAgreement,
    };
  }
  return { status: stuck ? "offline" : "loading" };
}

/** How long to wait for the session, and then for the profile, before saying we can't connect. */
export const AUTH_WAIT_MS = 15_000;

/**
 * Whose data to load: their id, or null for a visitor. Undefined while that isn't known yet: load
 * nothing then, because the answer would be a visitor's and thrown away a moment later. That always
 * ends, as "loading" turns into "offline" after a while.
 */
export function personFrom(state: AuthState): string | null | undefined {
  if (state.status === "loading") return undefined;
  return state.status === "ready" ? state.userId : null;
}
