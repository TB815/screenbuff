import { describe, expect, it } from "vitest";
import { authStateFrom, personFrom } from "./auth-state";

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
      needsAgreement: false,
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
        profile: { userId: "a", username: null, onboarded: false, needsAgreement: false },
        failedUserId: undefined,
      }),
    ).toEqual({
      status: "ready",
      signedIn: true,
      userId: "a",
      username: null,
      onboarded: false,
      needsAgreement: false,
    });
  });

  it("is ready with the username once loaded", () => {
    expect(
      authStateFrom({
        userId: "a",
        profile: { userId: "a", username: "ana", onboarded: true, needsAgreement: false },
        failedUserId: undefined,
      }),
    ).toEqual({
      status: "ready",
      signedIn: true,
      userId: "a",
      username: "ana",
      onboarded: true,
      needsAgreement: false,
    });
  });

  it("passes on whether setup is finished", () => {
    expect(
      authStateFrom({
        userId: "a",
        profile: { userId: "a", username: "ana", onboarded: false, needsAgreement: false },
        failedUserId: undefined,
      }),
    ).toEqual({
      status: "ready",
      signedIn: true,
      userId: "a",
      username: "ana",
      onboarded: false,
      needsAgreement: false,
    });
  });

  it("ignores another person's profile or failure", () => {
    const old = { userId: "a", username: "ana", onboarded: true, needsAgreement: false };
    expect(authStateFrom({ userId: "b", profile: old, failedUserId: "a" })).toEqual({
      status: "loading",
    });
  });
});

describe("a session check that takes too long", () => {
  const waiting = { userId: undefined, profile: undefined, failedUserId: undefined };
  it("is 'offline' (with Try again), never loading forever", () => {
    expect(authStateFrom({ ...waiting, late: true })).toEqual({ status: "offline" });
  });
  it("doesn't matter once the session is there", () => {
    const signedOut = authStateFrom({ ...waiting, userId: null, late: true });
    expect(signedOut).toMatchObject({ status: "ready", signedIn: false });
  });
});

describe("someone still setting up, when their profile can't be loaded again", () => {
  const profile = { userId: "a", username: null, onboarded: false, needsAgreement: false };
  it("is offline: what we know may be old, and would send them back a step", () => {
    const none = { userId: "a", profile, failedUserId: undefined };
    expect(authStateFrom({ ...none, late: true })).toEqual({ status: "offline" });
    expect(authStateFrom({ ...none, failedUserId: "a" })).toEqual({ status: "offline" });
  });
});

describe("personFrom: whose data a screen loads", () => {
  it("is not known while loading, so nothing is loaded for a visitor first", () => {
    expect(personFrom({ status: "loading" })).toBeUndefined();
  });
  it("is the person, or null for someone signed out or when we can't connect", () => {
    const ready = {
      status: "ready",
      username: "ann",
      onboarded: true,
      needsAgreement: false,
    } as const;
    expect(personFrom({ ...ready, signedIn: true, userId: "ann" })).toBe("ann");
    expect(personFrom({ ...ready, signedIn: false, userId: null })).toBeNull();
    expect(personFrom({ status: "offline" })).toBeNull();
  });
});

describe("the join step", () => {
  const profile = { userId: "a", username: "ana", onboarded: true, needsAgreement: true };
  it("is part of what we know about someone", () => {
    expect(authStateFrom({ userId: "a", profile, failedUserId: undefined })).toMatchObject({
      status: "ready",
      needsAgreement: true,
    });
  });
  it("isn't asked again from an old answer when loading fails right after agreeing", () => {
    expect(authStateFrom({ userId: "a", profile, failedUserId: "a", stale: true })).toEqual({
      status: "offline",
    });
  });
});
