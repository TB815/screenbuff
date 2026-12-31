// Who is signed in and what we know about them, apart from React so it can be tested without a phone.
import { AUTH_WAIT_MS, type AuthInputs, type AuthState, authStateFrom } from "./auth-state";

/** Who the saved session is for (null: nobody), or "unknown" when it couldn't be renewed right now. */
export type SessionAnswer = { userId: string | null } | "unknown";

export interface AuthSources {
  /** `again`: make a new attempt, even if one failed a moment ago. */
  readSession: (options: { again: boolean }) => Promise<SessionAnswer>;
  /** The profile of whoever is signed in. Throws when it can't check, which isn't "no profile". */
  readProfile: () => Promise<{
    username: string | null;
    onboarded_at: string | null;
    needsAgreement: boolean;
  } | null>;
  /** Someone is signed in: once each time, not when their session is renewed. */
  onPerson: (userId: string) => void;
}

/**
 * Taking too long only marks the wait as late, which shows the offline screen. Whatever arrives later
 * is still used if it is for the person signed in now, and that screen then goes away by itself.
 */
export function createAuthStore({ readSession, readProfile, onPerson }: AuthSources) {
  let inputs: AuthInputs = {
    userId: undefined,
    profile: undefined,
    failedUserId: undefined,
    late: false,
    stale: false,
  };
  let state: AuthState = authStateFrom(inputs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let run = 0;
  /** The newest load whose profile is in `inputs`. */
  let applied = 0;
  const listeners = new Set<() => void>();
  /** Waiting until it is no longer "loading". */
  let settling: (() => void)[] = [];
  /** Waiting for the newest profile load to end. */
  let refreshing: (() => void)[] = [];

  function set(next: Partial<AuthInputs>) {
    inputs = { ...inputs, ...next };
    state = authStateFrom(inputs);
    listeners.forEach((listen) => listen());
    if (state.status !== "loading") {
      settling.forEach((resolve) => resolve());
      settling = [];
    }
  }

  function stopWait() {
    clearTimeout(timer);
    timer = undefined;
  }

  function startWait() {
    stopWait();
    timer = setTimeout(() => {
      timer = undefined;
      set({ late: true, stale: true });
      // They can carry on with what we know.
      if (state.status === "ready") endRefresh();
    }, AUTH_WAIT_MS);
  }

  function endRefresh() {
    refreshing.forEach((resolve) => resolve());
    refreshing = [];
  }

  async function loadProfile(userId: string) {
    const mine = ++run;
    startWait();
    // "Loading" again while we retry (`stale` stays until there is an answer).
    set({ failedUserId: undefined, late: false });
    try {
      const loaded = await readProfile();
      // For someone who has left, or older than what we have.
      if (inputs.userId !== userId || mine < applied) return;
      applied = mine;
      stopWait();
      set({
        profile: {
          userId,
          username: loaded?.username ?? null,
          onboarded: !!loaded?.onboarded_at,
          needsAgreement: loaded?.needsAgreement ?? false,
        },
        failedUserId: undefined,
        late: false,
        stale: false,
      });
    } catch {
      // Only the newest load can say it failed: a newer one may still work.
      if (inputs.userId !== userId || mine !== run) return;
      stopWait();
      set({ failedUserId: userId, late: false, stale: true });
    }
    endRefresh();
  }

  function session(userId: string | null) {
    // The same person's session was renewed.
    if (inputs.userId === userId) return;
    run++;
    stopWait();
    endRefresh();
    set({ userId, failedUserId: undefined, late: false, stale: false });
    if (userId) {
      onPerson(userId);
      void loadProfile(userId);
    }
  }

  async function askSession(again: boolean) {
    const answer = await readSession({ again }).catch((): SessionAnswer => "unknown");
    // It came by itself meanwhile.
    if (inputs.userId !== undefined) return;
    if (answer !== "unknown") return session(answer.userId);
    stopWait();
    set({ late: true });
  }

  return {
    get: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Starts waiting for the saved session. Returns how to stop. */
    start(): () => void {
      startWait();
      return stopWait;
    },
    /** Someone's session came in, or they signed out (null). */
    session,
    /** The app started without a session: nobody is signed in, or theirs couldn't be renewed. */
    noFirstSession: () => void askSession(false),
    /**
     * Loads the profile again. Resolves when that ends, or takes too long for someone already set up.
     * Someone still setting up needs the answer to go on (they see the offline screen meanwhile).
     */
    refreshProfile(): Promise<void> {
      const { userId } = inputs;
      if (!userId) return Promise.resolve();
      return new Promise((resolve) => {
        refreshing.push(resolve);
        void loadProfile(userId);
      });
    },
    /** "Try again" on the offline screen. Resolves when we know, or when it takes too long again. */
    tryAgain(): Promise<void> {
      if (inputs.userId) void loadProfile(inputs.userId);
      else if (inputs.userId === undefined) {
        startWait();
        set({ late: false });
        void askSession(true);
      }
      if (state.status !== "loading") return Promise.resolve();
      return new Promise((resolve) => settling.push(resolve));
    },
  };
}
