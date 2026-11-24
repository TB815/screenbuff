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
import { supabase } from "./supabase";

export type AuthState =
  | { status: "loading" }
  // Signed in, but we couldn't load the profile (usually no connection).
  | { status: "offline" }
  | { status: "ready"; signedIn: boolean; username: string | null };

interface AuthContextValue {
  state: AuthState;
  /** Loads the profile again, for example right after choosing a username. */
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface LoadedProfile {
  userId: string;
  username: string | null;
}

/** Keeps track of who is signed in and whether they have a username yet. */
export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined until Supabase has read the saved session from secure storage.
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [profile, setProfile] = useState<LoadedProfile | undefined>();
  const [offline, setOffline] = useState(false);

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
    try {
      const loaded = await getMyProfile(supabase());
      setProfile({ userId, username: loaded?.username ?? null });
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) void loadProfile(userId);
  }, [userId, loadProfile]);

  const refreshProfile = useCallback(async () => {
    if (userId) await loadProfile(userId);
  }, [userId, loadProfile]);

  const state = useMemo<AuthState>(() => {
    if (session === undefined) return { status: "loading" };
    if (session === null) return { status: "ready", signedIn: false, username: null };
    // Only trust a profile loaded for this same person.
    if (profile?.userId === session.user.id) {
      return { status: "ready", signedIn: true, username: profile.username };
    }
    return offline ? { status: "offline" } : { status: "loading" };
  }, [session, profile, offline]);

  const value = useMemo(() => ({ state, refreshProfile }), [state, refreshProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}
