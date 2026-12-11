import { describe, expect, it } from "vitest";
import { canSeeProfile, FollowError, followErrorCopy, followRequestProblem } from "./social";
import { SafetyError } from "./safety";

describe("canSeeProfile", () => {
  it("shows public profiles to everyone", () => {
    expect(canSeeProfile("none", false)).toBe(true);
    expect(canSeeProfile("pending", false)).toBe(true);
  });
  it("shows a private profile only to its owner and accepted followers", () => {
    expect(canSeeProfile("self", true)).toBe(true);
    expect(canSeeProfile("accepted", true)).toBe(true);
    expect(canSeeProfile("pending", true)).toBe(false);
    expect(canSeeProfile("none", true)).toBe(false);
  });
});

describe("followErrorCopy", () => {
  it("explains a deleted account and falls back otherwise", () => {
    expect(followErrorCopy(new FollowError("user_not_found"))).toBe(
      "This account no longer exists.",
    );
    expect(followErrorCopy(new Error("offline"))).toBe(
      "We couldn't update that just now. Try again.",
    );
  });
});

describe("followRequestProblem", () => {
  it("says a request that was taken back is gone", () => {
    expect(followRequestProblem(new FollowError("request_not_found"), "dana")).toEqual({
      gone: true,
      copy: "That request is no longer pending.",
    });
  });
  it("keeps the request after any other failure", () => {
    expect(followRequestProblem(new Error("offline"), "dana")).toEqual({
      gone: false,
      copy: "We couldn't answer @dana just now. Try again.",
    });
  });
});

describe("followErrorCopy for limits", () => {
  it("uses the plan's wording for the daily limit and limited accounts", () => {
    expect(followErrorCopy(new SafetyError("daily_limit_reached"))).toBe(
      "That's the limit for today. Try again tomorrow.",
    );
    expect(followErrorCopy(new SafetyError("account_limited"))).toBe(
      "Your account is limited right now, so you can't post this.",
    );
    expect(followErrorCopy(new SafetyError("user_not_found"))).toBe(
      "We couldn't update that just now. Try again.",
    );
  });
});
