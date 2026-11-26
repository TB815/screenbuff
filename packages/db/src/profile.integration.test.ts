// Runs against the LOCAL Supabase stack. Needs SUPABASE_URL and SUPABASE_ANON_KEY in the
// environment (get them from `supabase status -o env`; the anon key is API_URL / ANON_KEY there).
// Run with: pnpm --filter @screenbuff/db test:integration
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScreenbuffClient, type ScreenbuffClient } from "./client";
import { claimUsername, getMyProfile } from "./profile";
import { UsernameError } from "./username";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error(
    "Set SUPABASE_URL and SUPABASE_ANON_KEY to the local stack values (see `supabase status -o env`: API_URL and ANON_KEY).",
  );
}

async function signedIn(email: string): Promise<ScreenbuffClient> {
  const client = createScreenbuffClient({
    SUPABASE_URL: url!,
    SUPABASE_ANON_KEY: anonKey!,
    AUTH_APPLE_ENABLED: false,
    AUTH_GOOGLE_ENABLED: false,
  });
  const { error } = await client.auth.signInWithPassword({ email, password: "password123" });
  if (error) throw error;
  return client;
}

describe("claimUsername (local stack)", () => {
  let alice: ScreenbuffClient;
  let bob: ScreenbuffClient;
  const name = `alice_${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    alice = await signedIn("alice@example.test");
    bob = await signedIn("bob@example.test");
  });

  afterAll(async () => {
    // Usernames can only be changed via claim_username, so reruns use fresh random names instead.
    await alice?.auth.signOut({ scope: "local" });
    await bob?.auth.signOut({ scope: "local" });
  });

  it("returns the caller's profile", async () => {
    const profile = await getMyProfile(alice);
    expect(profile?.username).toBe("alice");
  });

  it("rejects a name another user already has, ignoring case", async () => {
    await expect(claimUsername(bob, "ALICE")).rejects.toMatchObject({ reason: "taken" });
    await expect(claimUsername(bob, "ALICE")).rejects.toBeInstanceOf(UsernameError);
  });

  it("rejects reserved names", async () => {
    await expect(claimUsername(bob, "support")).rejects.toMatchObject({ reason: "reserved" });
  });

  it("lets a user with no username claim one, then blocks others from it", async () => {
    const profile = await claimUsername(bob, name.toUpperCase());
    expect(profile.username).toBe(name);
    await expect(claimUsername(alice, name)).rejects.toMatchObject({ reason: "taken" });
  });
});
