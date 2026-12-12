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

function newClient(): ScreenbuffClient {
  return createScreenbuffClient({
    SUPABASE_URL: url!,
    SUPABASE_ANON_KEY: anonKey!,
    AUTH_APPLE_ENABLED: false,
    AUTH_GOOGLE_ENABLED: false,
    SITE_URL: "https://screenbuff.vercel.app",
    SITE_INDEXING: false,
  });
}

async function signedIn(email: string): Promise<ScreenbuffClient> {
  const client = newClient();
  const { error } = await client.auth.signInWithPassword({ email, password: "password123" });
  if (error) throw error;
  return client;
}

// A brand-new person with no username. Usernames can't be cleared again through the app, so
// claiming one on a seeded user (bob) would change him for every other test file.
async function newUser(): Promise<ScreenbuffClient> {
  const client = newClient();
  const email = `claim_${Math.random().toString(36).slice(2, 10)}@example.test`;
  const { error } = await client.auth.signUp({ email, password: "password123" });
  if (error) throw error;
  return client;
}

describe("claimUsername (local stack)", () => {
  let alice: ScreenbuffClient;
  let newcomer: ScreenbuffClient;
  const name = `alice_${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    alice = await signedIn("alice@example.test");
    newcomer = await newUser();
  });

  afterAll(async () => {
    // Each run uses a fresh throwaway user and name, so nothing needs undoing.
    await alice?.auth.signOut({ scope: "local" });
    await newcomer?.auth.signOut({ scope: "local" });
  });

  it("returns the caller's profile", async () => {
    const profile = await getMyProfile(alice);
    expect(profile?.username).toBe("alice");
  });

  it("rejects a name another user already has, ignoring case", async () => {
    await expect(claimUsername(newcomer, "ALICE")).rejects.toMatchObject({ reason: "taken" });
    await expect(claimUsername(newcomer, "ALICE")).rejects.toBeInstanceOf(UsernameError);
  });

  it("rejects reserved names", async () => {
    await expect(claimUsername(newcomer, "support")).rejects.toMatchObject({ reason: "reserved" });
  });

  it("lets a new user with no username claim one, then blocks others from it", async () => {
    const profile = await claimUsername(newcomer, name.toUpperCase());
    expect(profile.username).toBe(name);
    await expect(claimUsername(alice, name)).rejects.toMatchObject({ reason: "taken" });
  });
});
