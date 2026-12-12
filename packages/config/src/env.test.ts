import { describe, expect, test } from "vitest";
import { parsePublicEnv, parseServerEnv } from "./env";

const validSource = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
};

describe("parsePublicEnv", () => {
  test("throws naming SUPABASE_URL and SUPABASE_ANON_KEY when both are missing", () => {
    let message = "";
    try {
      parsePublicEnv({});
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("SUPABASE_URL");
    expect(message).toContain("SUPABASE_ANON_KEY");
  });

  test("AUTH_APPLE_ENABLED defaults to false", () => {
    const env = parsePublicEnv(validSource);
    expect(env.AUTH_APPLE_ENABLED).toBe(false);
  });

  test('AUTH_GOOGLE_ENABLED "true" parses to true', () => {
    const env = parsePublicEnv({ ...validSource, AUTH_GOOGLE_ENABLED: "true" });
    expect(env.AUTH_GOOGLE_ENABLED).toBe(true);
  });

  test("rejects SUPABASE_URL that is not a URL", () => {
    expect(() => parsePublicEnv({ ...validSource, SUPABASE_URL: "not-a-url" })).toThrow(
      /SUPABASE_URL/,
    );
  });

  test('POSTHOG_KEY "" parses to undefined', () => {
    const env = parsePublicEnv({ ...validSource, POSTHOG_KEY: "" });
    expect(env.POSTHOG_KEY).toBeUndefined();
  });

  test('AUTH_APPLE_ENABLED "" parses to false', () => {
    const env = parsePublicEnv({ ...validSource, AUTH_APPLE_ENABLED: "" });
    expect(env.AUTH_APPLE_ENABLED).toBe(false);
  });

  test('AUTH_GOOGLE_ENABLED "yes" throws naming AUTH_GOOGLE_ENABLED', () => {
    expect(() => parsePublicEnv({ ...validSource, AUTH_GOOGLE_ENABLED: "yes" })).toThrow(
      /AUTH_GOOGLE_ENABLED/,
    );
  });
});

describe("parseServerEnv", () => {
  test("throws naming SUPABASE_SERVICE_ROLE_KEY when it is missing", () => {
    expect(() => parseServerEnv(validSource)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  test("succeeds and returns SUPABASE_SERVICE_ROLE_KEY when all required keys are present", () => {
    const env = parseServerEnv({
      ...validSource,
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
    });
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe("test-service-role-key");
  });
});

describe("site settings", () => {
  test("SITE_URL defaults to the vercel address and SITE_INDEXING to false", () => {
    const env = parsePublicEnv(validSource);
    expect(env.SITE_URL).toBe("https://screenbuff.vercel.app");
    expect(env.SITE_INDEXING).toBe(false);
  });

  test("SITE_URL blank counts as unset, and a real value is kept", () => {
    expect(parsePublicEnv({ ...validSource, SITE_URL: "" }).SITE_URL).toBe(
      "https://screenbuff.vercel.app",
    );
    expect(parsePublicEnv({ ...validSource, SITE_URL: "https://screenbuff.app" }).SITE_URL).toBe(
      "https://screenbuff.app",
    );
  });

  test('SITE_INDEXING "true" parses to true, and a bad SITE_URL is rejected', () => {
    expect(parsePublicEnv({ ...validSource, SITE_INDEXING: "true" }).SITE_INDEXING).toBe(true);
    expect(() => parsePublicEnv({ ...validSource, SITE_URL: "nope" })).toThrow(/SITE_URL/);
  });
});
