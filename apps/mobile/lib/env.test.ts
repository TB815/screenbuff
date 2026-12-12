import { describe, expect, it } from "vitest";
import { publicEnvFrom } from "./env";

describe("publicEnvFrom", () => {
  it("maps EXPO_PUBLIC_ variables onto the shared unprefixed keys", () => {
    const env = publicEnvFrom({
      EXPO_PUBLIC_SUPABASE_URL: "http://10.0.2.2:54321",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon",
      EXPO_PUBLIC_AUTH_APPLE_ENABLED: "true",
    });
    expect(env).toEqual({
      SUPABASE_URL: "http://10.0.2.2:54321",
      SUPABASE_ANON_KEY: "anon",
      AUTH_APPLE_ENABLED: true,
      AUTH_GOOGLE_ENABLED: false,
      SITE_URL: "https://screenbuff.vercel.app",
      SITE_INDEXING: false,
    });
  });

  it("maps EXPO_PUBLIC_SITE_URL and EXPO_PUBLIC_SITE_INDEXING", () => {
    const env = publicEnvFrom({
      EXPO_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "anon",
      EXPO_PUBLIC_SITE_URL: "https://screenbuff.app",
      EXPO_PUBLIC_SITE_INDEXING: "true",
    });
    expect(env.SITE_URL).toBe("https://screenbuff.app");
    expect(env.SITE_INDEXING).toBe(true);
  });

  it("ignores unprefixed variables, so nothing server-only leaks in by accident", () => {
    expect(() =>
      publicEnvFrom({ SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_ANON_KEY: "anon" }),
    ).toThrow(/SUPABASE_URL/);
  });
});
