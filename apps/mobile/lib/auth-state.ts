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
}

/**
 * What the gate should act on. "ready" only once we really know: a failed profile load is
 * "offline", never "no username", so a signed-in person is never sent to onboarding or setup by mistake.
 */
export function authStateFrom({ userId, profile, failedUserId }: AuthInputs): AuthState {
  if (userId === undefined) return { status: "loading" };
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
