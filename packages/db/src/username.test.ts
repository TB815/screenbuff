import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RESERVED_USERNAMES, usernameErrorCopy, validateUsername } from "./username";

describe("validateUsername", () => {
  it("lowercases a valid name", () => {
    expect(validateUsername("TylerB")).toEqual({ ok: true, value: "tylerb" });
  });
  it("rejects too short", () => {
    expect(validateUsername("ab")).toEqual({ ok: false, reason: "too_short" });
  });
  it("rejects too long", () => {
    expect(validateUsername("a".repeat(21))).toEqual({ ok: false, reason: "too_long" });
  });
  it("rejects bad characters", () => {
    expect(validateUsername("a b")).toEqual({ ok: false, reason: "bad_characters" });
  });
  it("rejects reserved names, ignoring case", () => {
    expect(validateUsername("Admin")).toEqual({ ok: false, reason: "reserved" });
  });
});

describe("usernameErrorCopy", () => {
  it("has friendly copy for taken", () => {
    expect(usernameErrorCopy("taken")).toBe("Someone already has that one. Try another?");
  });
  it("has copy for every reason, without exclamation marks", () => {
    for (const r of ["too_short", "too_long", "bad_characters", "reserved", "taken"] as const) {
      expect(usernameErrorCopy(r)).not.toContain("!");
      expect(usernameErrorCopy(r).length).toBeGreaterThan(0);
    }
  });
});

describe("RESERVED_USERNAMES", () => {
  it("matches the list in the profiles migration", () => {
    const sql = readFileSync(
      new URL("../../../supabase/migrations/20261123000000_profiles.sql", import.meta.url),
      "utf8",
    );
    const block = /insert into public\.reserved_usernames \(name\) values([\s\S]*?);/.exec(sql);
    expect(block).not.toBeNull();
    const fromSql = [...block![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect([...RESERVED_USERNAMES].sort()).toEqual([...fromSql].sort());
  });
});
