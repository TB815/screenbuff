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
    };

export interface LoadedProfile {
  userId: string;
  username: string | null;
  onboarded: boolean;
}

export interface AuthInputs {
  /** undefined until the saved session has been read; null when signed out. */
  userId: string | null | undefined;
  /** The last profile loaded, for whichever user it belongs to. */
  profile: LoadedProfile | undefined;
  /** The user whose profile last failed to load, if the latest try failed. */
  failedUserId: string | undefined;
  /** The saved session still hasn't been read after a while (renewing it can hang without a connection). */
  sessionLate?: boolean;
}

/**
 * What the gate should act on. "ready" only once we really know: a failed profile load is
 * "offline", never "no username", so a signed-in person is never sent to onboarding or setup by mistake.
 */
export function authStateFrom({
  userId,
  profile,
  failedUserId,
  sessionLate = false,
}: AuthInputs): AuthState {
  if (userId === undefined) return { status: sessionLate ? "offline" : "loading" };
  if (userId === null) {
    return { status: "ready", signedIn: false, userId: null, username: null, onboarded: false };
  }
  // Only trust a profile loaded for this same person.
  if (profile?.userId === userId) {
    return {
      status: "ready",
      signedIn: true,
      userId,
      username: profile.username,
      onboarded: profile.onboarded,
    };
  }
  return failedUserId === userId ? { status: "offline" } : { status: "loading" };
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

/** Fails if there is no answer in time. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timed_out")), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
