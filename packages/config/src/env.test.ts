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
});

describe("parseServerEnv", () => {
  test("throws naming SUPABASE_SERVICE_ROLE_KEY when it is missing", () => {
    expect(() => parseServerEnv(validSource)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });
});
