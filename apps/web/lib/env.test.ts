import { describe, expect, it } from "vitest";
import { publicEnvFrom } from "./env";

describe("publicEnvFrom", () => {
  it("maps NEXT_PUBLIC_ variables onto the shared unprefixed keys", () => {
    const env = publicEnvFrom({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: "true",
    });
    expect(env).toEqual({
      SUPABASE_URL: "http://127.0.0.1:54321",
      SUPABASE_ANON_KEY: "anon",
      AUTH_APPLE_ENABLED: false,
      AUTH_GOOGLE_ENABLED: true,
    });
  });

  it("ignores unprefixed variables, so nothing server-only leaks in by accident", () => {
    expect(() =>
      publicEnvFrom({ SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_ANON_KEY: "anon" }),
    ).toThrow(/SUPABASE_URL/);
  });
});
