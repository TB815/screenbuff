import { describe, expect, it } from "vitest";
import { redact, redactText, scrub } from "./scrub";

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

describe("scrub, secret-bearing keys", () => {
  it("drops tokens, secrets, cookies, verifiers, JWTs and credentials anywhere in the key", () => {
    expect(
      scrub({
        token_hash: "a",
        client_secret: "b",
        "x-api-key": "c",
        xApiKey: "d",
        oauth_code: "e",
        pkce_code: "f",
        code_verifier: "g",
        "set-cookie": "h",
        jwt_payload: "i",
        credential_id: "j",
        keep: 1,
      }),
    ).toEqual({ keep: 1 });
  });

  it("still keeps status, error and country codes", () => {
    const kept = {
      status_code: 200,
      error_code: "23505",
      country_code: "US",
      "http.response.status_code": 404,
    };
    expect(scrub(kept)).toEqual(kept);
  });
});

describe("redact, links without a scheme", () => {
  it("drops the query from paths and from target/path keys", () => {
    expect(redact({ "http.target": "/auth/callback?code=x" })).toEqual({
      "http.target": "/auth/callback",
    });
    expect(redact({ request_path: "auth/callback?code=x#y" })).toEqual({
      request_path: "auth/callback",
    });
    expect(redact({ note: "/auth/callback?code=x" })).toEqual({ note: "/auth/callback" });
  });
});

describe("redact, things that look like emails but aren't", () => {
  it("keeps release names and pnpm paths, and still redacts real emails", () => {
    const text = "app.screenbuff@0.0.0+1 in node_modules/.pnpm/@supabase+auth-js@2.80.0/dist";
    expect(redactText(text)).toBe(text);
    expect(redactText("mail Tyler.B@Example.COM now")).toBe("mail [email] now");
    expect(scrub({ release: "app.screenbuff@0.0.0+1", who: "a@b.co" })).toEqual({
      release: "app.screenbuff@0.0.0+1",
    });
  });
});
