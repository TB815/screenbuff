import { describe, expect, it } from "vitest";
import { scrub } from "./scrub";

describe("scrub", () => {
  it("removes an email key and keeps the rest", () => {
    expect(scrub({ email: "a@b.com", plan: "free" })).toEqual({ plan: "free" });
  });

  it("removes sensitive keys at any depth, ignoring case", () => {
    expect(scrub({ user: { Email: "x", id: "u1" } })).toEqual({ user: { id: "u1" } });
    expect(scrub({ a: [{ PASSWORD: "p", ok: 1 }] })).toEqual({ a: [{ ok: 1 }] });
  });

  it("removes phone, password, token and code keys", () => {
    expect(scrub({ phone: "1", password: "2", token: "3", code: "4", keep: "5" })).toEqual({
      keep: "5",
    });
  });

  it("removes a key whose string value contains an email address", () => {
    expect(scrub({ note: "contact me at a@b.com" })).toEqual({});
  });

  it("drops email strings inside arrays", () => {
    expect(scrub({ list: ["a@b.com", "fine"] })).toEqual({ list: ["fine"] });
  });

  it("keeps non-string values", () => {
    expect(scrub({ count: 3, on: false, none: null, nested: { n: 1 } })).toEqual({
      count: 3,
      on: false,
      none: null,
      nested: { n: 1 },
    });
  });

  it("does not change its input", () => {
    const input = { email: "a@b.com", nested: { token: "t", ok: 1 } };
    scrub(input);
    expect(input).toEqual({ email: "a@b.com", nested: { token: "t", ok: 1 } });
  });
});

describe("scrub, harder cases", () => {
  it("drops keys that contain a sensitive word", () => {
    expect(scrub({ access_token: "t", emailAddress: "x", status: "ok" })).toEqual({ status: "ok" });
  });

  it("keeps dates", () => {
    const when = new Date("2026-01-01");
    expect(scrub({ when })).toEqual({ when });
  });

  it("does not crash on circular objects", () => {
    const loop: Record<string, unknown> = { name: "a" };
    loop.self = loop;
    expect(scrub({ loop })).toEqual({ loop: { name: "a", self: "[circular]" } });
  });

  it("stops at a sane depth", () => {
    let deep: Record<string, unknown> = { end: true };
    for (let i = 0; i < 50; i++) deep = { next: deep };
    expect(() => scrub(deep)).not.toThrow();
  });
});

describe("scrub, which keys count as sensitive", () => {
  it("keeps status and error codes and other harmless keys", () => {
    const kept = {
      "http.response.status_code": 404,
      error_code: "23505",
      country_code: "US",
      statusCode: 500,
      security: "ok",
    };
    expect(scrub(kept)).toEqual(kept);
  });

  it("drops tokens, secrets and auth or login codes", () => {
    expect(
      scrub({
        access_token: "a",
        refreshToken: "b",
        id_token: "c",
        auth_code: "d",
        otp: "e",
        verification_code: "f",
        emailAddress: "g",
        api_key: "h",
        keep: 1,
      }),
    ).toEqual({ keep: 1 });
  });
});
