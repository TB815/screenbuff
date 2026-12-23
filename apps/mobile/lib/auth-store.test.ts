import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_WAIT_MS } from "./auth-state";
import { type AuthSources, createAuthStore, type SessionAnswer } from "./auth-store";

/** Something that answers, or fails, when told to. */
function pending<T>() {
  let answer!: (value: T) => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { promise, answer, fail };
}
type Row = { username: string | null; onboarded_at: string | null } | null;
const done = (username: string): Row => ({ username, onboarded_at: "2026-12-01" });

function setUp() {
  const profiles: ReturnType<typeof pending<Row>>[] = [];
  const sessions: ReturnType<typeof pending<SessionAnswer>>[] = [];
  const readSession = vi.fn<AuthSources["readSession"]>(() => {
    const next = pending<SessionAnswer>();
    sessions.push(next);
    return next.promise;
  });
  const readProfile = vi.fn(() => {
    const next = pending<Row>();
    profiles.push(next);
    return next.promise;
  });
  const onPerson = vi.fn();
  const store = createAuthStore({ readSession, readProfile, onPerson });
  store.start();
  return { store, profiles, sessions, readSession, readProfile, onPerson };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const tooLong = () => vi.advanceTimersByTimeAsync(AUTH_WAIT_MS);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("a session that takes too long", () => {
  it("is offline after the wait, and Try again asks again, busy until there is an answer", async () => {
    const { store, sessions, profiles, readSession } = setUp();
    await tooLong();
    expect(store.get().status).toBe("offline");

    let busy = true;
    void store.tryAgain().then(() => (busy = false));
    expect(readSession).toHaveBeenLastCalledWith({ again: true });
    expect(store.get().status).toBe("loading");
    sessions[0]?.answer({ userId: "ann" });
    await settle();
    expect(busy).toBe(true);
    profiles[0]?.answer(done("ann"));
    await settle();
    expect(busy).toBe(false);
    expect(store.get()).toMatchObject({ status: "ready", userId: "ann", username: "ann" });
  });

  it("frees the button after another wait, or at once when the renewal fails again", async () => {
    const { store, sessions } = setUp();
    await tooLong();
    const hung = store.tryAgain();
    await tooLong();
    await hung;
    expect(store.get().status).toBe("offline");

    const failing = store.tryAgain();
    sessions[1]?.answer("unknown");
    await failing;
    expect(store.get().status).toBe("offline");
  });

  it("is used when it comes by itself, and an older answer never replaces it", async () => {
    const { store, sessions, profiles } = setUp();
    await tooLong();
    void store.tryAgain();
    store.session("ann");
    profiles[0]?.answer(done("ann"));
    sessions[0]?.answer({ userId: null });
    await settle();
    expect(store.get()).toMatchObject({ status: "ready", userId: "ann" });
  });
});

describe("starting without a session", () => {
  it("is signed out only when there really is none", async () => {
    const { store, sessions, readSession } = setUp();
    store.noFirstSession();
    expect(readSession).toHaveBeenLastCalledWith({ again: false });
    expect(store.get().status).toBe("loading");
    sessions[0]?.answer({ userId: null });
    await settle();
    expect(store.get()).toMatchObject({ status: "ready", signedIn: false });
  });

  it("is offline, not signed out, when renewing it failed", async () => {
    const { store, sessions } = setUp();
    store.noFirstSession();
    sessions[0]?.answer("unknown");
    await settle();
    expect(store.get().status).toBe("offline");
  });
});

describe("a profile that takes too long", () => {
  it("is still applied when it arrives, so the offline screen goes away by itself", async () => {
    const { store, profiles } = setUp();
    store.session("ann");
    await tooLong();
    expect(store.get().status).toBe("offline");
    profiles[0]?.answer(done("ann"));
    await settle();
    expect(store.get()).toMatchObject({ status: "ready", username: "ann" });
  });

  it("changes nothing when the timer would have fired after the answer", async () => {
    const { store, profiles } = setUp();
    store.session("ann");
    profiles[0]?.answer(done("ann"));
    await settle();
    const before = store.get();
    await tooLong();
    expect(store.get()).toBe(before);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("doesn't let an older answer or failure undo a newer one", async () => {
    const { store, profiles } = setUp();
    store.session("ann");
    await tooLong();
    void store.tryAgain();
    profiles[1]?.answer(done("ann"));
    await settle();
    profiles[0]?.answer({ username: null, onboarded_at: null });
    await settle();
    expect(store.get()).toMatchObject({ status: "ready", username: "ann" });
  });

  it("waits for the new username in onboarding instead of going back to picking one", async () => {
    const { store, profiles } = setUp();
    store.session("ann");
    profiles[0]?.answer({ username: null, onboarded_at: null });
    await settle();
    let finished = false;
    void store.refreshProfile().then(() => (finished = true));
    expect(store.get()).toMatchObject({ status: "ready", username: null });
    await tooLong();
    expect(finished).toBe(false);
    expect(store.get().status).toBe("offline");
    profiles[1]?.answer({ username: "ann", onboarded_at: null });
    await settle();
    expect(finished).toBe(true);
    expect(store.get()).toMatchObject({ status: "ready", username: "ann" });
  });

  it("keeps someone who is all set up in the app when a refresh fails", async () => {
    const { store, profiles } = setUp();
    store.session("ann");
    profiles[0]?.answer(done("ann"));
    await settle();
    const refresh = store.refreshProfile();
    profiles[1]?.fail(new Error("no connection"));
    await refresh;
    expect(store.get()).toMatchObject({ status: "ready", username: "ann" });
  });
});

describe("refreshing someone who is all set up", () => {
  it("doesn't keep them waiting when it hangs", async () => {
    const { store, profiles } = setUp();
    store.session("ann");
    profiles[0]?.answer(done("ann"));
    await settle();
    let finished = false;
    void store.refreshProfile().then(() => (finished = true));
    await tooLong();
    expect(finished).toBe(true);
    expect(store.get()).toMatchObject({ status: "ready", username: "ann" });
  });
});

describe("someone else signing in", () => {
  it("is noticed once, not each time their session is renewed", () => {
    const { store, onPerson, readProfile } = setUp();
    store.session("ann");
    store.session("ann");
    store.session("bob");
    expect(onPerson.mock.calls).toEqual([["ann"], ["bob"]]);
    expect(readProfile).toHaveBeenCalledTimes(2);
  });

  it("ignores the previous person's late profile and late failure", async () => {
    for (const end of ["answer", "fail"] as const) {
      const { store, profiles } = setUp();
      store.session("ann");
      store.session("bob");
      if (end === "answer") profiles[0]?.answer(done("ann"));
      else profiles[0]?.fail(new Error("no connection"));
      await settle();
      expect(store.get().status).toBe("loading");
      profiles[1]?.fail(new Error("no connection"));
      await settle();
      expect(store.get().status).toBe("offline");
      const again = store.tryAgain();
      profiles[2]?.answer(done("bob"));
      await again;
      expect(store.get()).toMatchObject({ status: "ready", userId: "bob", username: "bob" });
    }
  });

  it("ends a wait for the person who left", async () => {
    const { store } = setUp();
    store.session("ann");
    const refresh = store.refreshProfile();
    store.session(null);
    await refresh;
    expect(store.get()).toMatchObject({ status: "ready", signedIn: false });
  });
});
