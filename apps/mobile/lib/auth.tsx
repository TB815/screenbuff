import { identify } from "@screenbuff/analytics";
import { getMyProfile, needsToAgree } from "@screenbuff/db";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import type { AuthState } from "./auth-state";
import { createAuthStore } from "./auth-store";
import { readSession } from "./renewal";
import { supabase } from "./supabase";

export type { AuthState } from "./auth-state";

interface AuthContextValue {
  state: AuthState;
  /** Loads the profile again: after choosing a username or finishing setup. */
  refreshProfile: () => Promise<void>;
  /** "Try again" on the offline screen: asks for the session or the profile again. */
  tryAgain: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Keeps track of who is signed in, whether they have a username yet and whether setup is done. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() =>
    createAuthStore({
      readSession: (options) => readSession(supabase().auth, options),
      readProfile: async () => {
        const [profile, needsAgreement] = await Promise.all([
          getMyProfile(supabase()),
          needsToAgree(supabase()),
        ]);
        return profile && { ...profile, needsAgreement };
      },
      // The id only, never the email.
      onPerson: identify,
    }),
  );
  const state = useSyncExternalStore(store.subscribe, store.get);

  useEffect(() => {
    const auth = supabase().auth;
    const stopWait = store.start();
    // Fires once with the saved session, then on every sign-in, sign-out and token refresh.
    const { data } = auth.onAuthStateChange((event, next) => {
      if (event === "INITIAL_SESSION" && !next) return store.noFirstSession();
      store.session(next?.user.id ?? null);
    });

    // Refresh the session while the app is on screen and pause it in the background, so a
    // phone that was asleep for hours gets a fresh session as soon as the app is opened.
    const onAppState = (appState: string | null | undefined) => {
      if (appState === "active") void auth.startAutoRefresh();
      else void auth.stopAutoRefresh();
    };
    onAppState(AppState.currentState);
    const appState = AppState.addEventListener("change", onAppState);

    return () => {
      stopWait();
      data.subscription.unsubscribe();
      appState.remove();
    };
  }, [store]);

  const value = useMemo(
    () => ({ state, refreshProfile: store.refreshProfile, tryAgain: store.tryAgain }),
    [state, store],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}
