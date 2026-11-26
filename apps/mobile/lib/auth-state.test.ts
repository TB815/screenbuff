import { describe, expect, it } from "vitest";
import { authStateFrom } from "./auth-state";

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
