import { afterEach, describe, expect, it, vi } from "vitest";
import { authStateFrom, personFrom, within } from "./auth-state";

const none = { profile: undefined, failedUserId: undefined };

describe("authStateFrom", () => {
  it("is loading until the saved session has been read", () => {
    expect(authStateFrom({ userId: undefined, ...none })).toEqual({ status: "loading" });
  });

  it("is signed out when there is no session", () => {
    expect(authStateFrom({ userId: null, ...none })).toEqual({
      status: "ready",
      signedIn: false,
      userId: null,
      username: null,
      onboarded: false,
    });
  });

  it("is loading while the profile loads", () => {
    expect(authStateFrom({ userId: "a", ...none })).toEqual({ status: "loading" });
  });

  it("is offline when the profile load fails, never 'no username'", () => {
    expect(authStateFrom({ userId: "a", profile: undefined, failedUserId: "a" })).toEqual({
      status: "offline",
    });
  });

  it("goes to onboarding when the profile has no username", () => {
    expect(
      authStateFrom({
        userId: "a",
        profile: { userId: "a", username: null, onboarded: false },
        failedUserId: undefined,
      }),
    ).toEqual({ status: "ready", signedIn: true, userId: "a", username: null, onboarded: false });
  });

  it("is ready with the username once loaded", () => {
    expect(
      authStateFrom({
        userId: "a",
        profile: { userId: "a", username: "ana", onboarded: true },
        failedUserId: undefined,
      }),
    ).toEqual({ status: "ready", signedIn: true, userId: "a", username: "ana", onboarded: true });
  });

  it("passes on whether setup is finished", () => {
    expect(
      authStateFrom({
        userId: "a",
        profile: { userId: "a", username: "ana", onboarded: false },
        failedUserId: undefined,
      }),
    ).toEqual({ status: "ready", signedIn: true, userId: "a", username: "ana", onboarded: false });
  });

  it("ignores another person's profile or failure", () => {
    const old = { userId: "a", username: "ana", onboarded: true };
    expect(authStateFrom({ userId: "b", profile: old, failedUserId: "a" })).toEqual({
      status: "loading",
    });
  });
});

describe("a session check that takes too long", () => {
  const waiting = { userId: undefined, profile: undefined, failedUserId: undefined };
  it("is 'offline' (with Try again), never loading forever", () => {
    expect(authStateFrom({ ...waiting, sessionLate: true })).toEqual({ status: "offline" });
  });
  it("doesn't matter once the session is there", () => {
    const signedOut = authStateFrom({ ...waiting, userId: null, sessionLate: true });
    expect(signedOut).toMatchObject({ status: "ready", signedIn: false });
  });
});

describe("personFrom: whose data a screen loads", () => {
  it("is not known while loading, so nothing is loaded for a visitor first", () => {
    expect(personFrom({ status: "loading" })).toBeUndefined();
  });
  it("is the person, or null for someone signed out or when we can't connect", () => {
    const ready = { status: "ready", username: "ann", onboarded: true } as const;
    expect(personFrom({ ...ready, signedIn: true, userId: "ann" })).toBe("ann");
    expect(personFrom({ ...ready, signedIn: false, userId: null })).toBeNull();
    expect(personFrom({ status: "offline" })).toBeNull();
  });
});

describe("within", () => {
  afterEach(() => void vi.useRealTimers());
  it("fails when there is no answer in time", async () => {
    vi.useFakeTimers();
    const result = expect(within(new Promise(() => {}), 1000)).rejects.toThrow("timed_out");
    await vi.advanceTimersByTimeAsync(1000);
    await result;
  });
  it("passes on an answer or a failure, and leaves no timer behind", async () => {
    vi.useFakeTimers();
    await expect(within(Promise.resolve("me"), 1000)).resolves.toBe("me");
    await expect(within(Promise.reject(new Error("no")), 1000)).rejects.toThrow("no");
    expect(vi.getTimerCount()).toBe(0);
  });
});
