import { describe, expect, it } from "vitest";
import {
  changedProfileDetails,
  cleanProfileDetails,
  usernameCooldownErrorCopy,
  usernameLockedCopy,
  usernameNextChangeAt,
} from "./profile-edit";

const NOW = new Date("2026-12-12T12:00:00Z");

describe("usernameNextChangeAt", () => {
  it("is null when the username was never changed", () => {
    expect(usernameNextChangeAt(null, NOW)).toBeNull();
  });

  it("is 30 days after a change made yesterday", () => {
    expect(usernameNextChangeAt("2026-12-11T12:00:00Z", NOW)?.toISOString()).toBe(
      "2027-01-10T12:00:00.000Z",
    );
  });

  it("is null once 30 days have passed", () => {
    expect(usernameNextChangeAt("2026-11-11T12:00:00Z", NOW)).toBeNull();
  });
});

describe("username dates in words", () => {
  const next = new Date("2026-12-30T12:00:00Z");

  it("says when the field unlocks", () => {
    expect(usernameLockedCopy(next)).toBe("You can change it again on December 30.");
  });

  it("says when a refused change can happen", () => {
    expect(usernameCooldownErrorCopy(next)).toBe(
      "You can change your username again on December 30.",
    );
  });
});

describe("changedProfileDetails", () => {
  const saved = { displayName: "Ann", bio: "Waiting bio" };
  it("leaves out what is the same, so waiting words keep their place", () => {
    expect(changedProfileDetails({ display_name: "Annie", bio: "Waiting bio" }, saved)).toEqual({
      display_name: "Annie",
    });
    expect(changedProfileDetails({ display_name: "Ann", bio: "Waiting bio" }, saved)).toEqual({});
  });
  it("sends a cleared field as nothing, and an empty one that stays empty not at all", () => {
    expect(changedProfileDetails({ display_name: "Ann", bio: null }, saved)).toEqual({ bio: null });
    const empty = { displayName: "", bio: "" };
    expect(changedProfileDetails({ display_name: null, bio: null }, empty)).toEqual({});
  });
});

describe("cleanProfileDetails", () => {
  it("trims and turns empty fields into none", () => {
    expect(cleanProfileDetails({ displayName: "  Tyler  ", bio: "   " })).toEqual({
      ok: true,
      value: { display_name: "Tyler", bio: null },
    });
  });

  it("accepts the longest allowed name and bio", () => {
    const result = cleanProfileDetails({ displayName: "n".repeat(50), bio: "b".repeat(300) });
    expect(result.ok).toBe(true);
  });

  it("refuses a name over 50 characters", () => {
    expect(cleanProfileDetails({ displayName: "n".repeat(51), bio: "" })).toEqual({
      ok: false,
      field: "displayName",
      message: "Names can be up to 50 characters.",
    });
  });

  it("refuses a bio over 300 characters", () => {
    expect(cleanProfileDetails({ displayName: "", bio: "b".repeat(301) })).toEqual({
      ok: false,
      field: "bio",
      message: "Bios can be up to 300 characters.",
    });
  });

  it("counts emoji as one character each, like the database", () => {
    expect(cleanProfileDetails({ displayName: "🎬".repeat(50), bio: "" }).ok).toBe(true);
  });
});
