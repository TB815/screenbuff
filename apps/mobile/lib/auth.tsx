import { identify } from "@screenbuff/analytics";
import { getMyProfile } from "@screenbuff/db";
import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import {
  AUTH_WAIT_MS,
  authStateFrom,
  type AuthState,
  type LoadedProfile,
  within,
} from "./auth-state";
import { supabase } from "./supabase";

export type { AuthState } from "./auth-state";

interface AuthContextValue {
  state: AuthState;
  /** Loads the profile again: after choosing a username, finishing setup, or "Try again" offline. */
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Keeps track of who is signed in, whether they have a username yet and whether setup is done. */
export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined until Supabase has read the saved session from secure storage.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profile, setProfile] = useState<LoadedProfile | undefined>();
  // Tied to a user, so a failure for one person never shows for the next.
  const [failedUserId, setFailedUserId] = useState<string | undefined>();
  const [sessionLate, setSessionLate] = useState(false);

  useEffect(() => {
    const auth = supabase().auth;
    // Fires once with the saved session, then on every sign-in, sign-out and token refresh.
    const { data } = auth.onAuthStateChange((_event, next) => setSession(next));

    // Refresh the session while the app is on screen and pause it in the background, so a
    // phone that was asleep for hours gets a fresh session as soon as the app is opened.
    const onAppState = (state: string | null | undefined) => {
      if (state === "active") void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    };
    onAppState(AppState.currentState);
    const appState = AppState.addEventListener("change", onAppState);

    return () => {
      data.subscription.unsubscribe();
      appState.remove();
    };
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    // Clearing the failure first shows "loading" again while we retry.
    setFailedUserId(undefined);
    try {
      // Throws when it can't check (no connection, or no answer in time): that becomes "offline", not "no username".
      const loaded = await within(getMyProfile(supabase()), AUTH_WAIT_MS);
      setProfile({
        userId,
        username: loaded?.username ?? null,
        onboarded: !!loaded?.onboarded_at,
      });
    } catch {
      setFailedUserId(userId);
    }
  }, []);

  const userId = session === undefined ? undefined : (session?.user.id ?? null);
  // Says we can't connect rather than waiting forever. If the session comes later, it is used as usual.
  const sessionKnown = userId !== undefined;
  useEffect(() => {
    if (sessionKnown) return;
    const timer = setTimeout(() => setSessionLate(true), AUTH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [sessionKnown]);
  useEffect(() => {
    if (userId) {
      // The id only, never the email.
      identify(userId);
      void loadProfile(userId);
    }
  }, [userId, loadProfile]);

  const refreshProfile = useCallback(async () => {
    if (userId) await loadProfile(userId);
  }, [userId, loadProfile]);

  const state = useMemo(
    () => authStateFrom({ userId, profile, failedUserId, sessionLate }),
    [userId, profile, failedUserId, sessionLate],
  );

  const value = useMemo(() => ({ state, refreshProfile }), [state, refreshProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}
