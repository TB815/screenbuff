import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
} from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import type { ScreenbuffClient } from "./client";
import { ActiveMembershipError, deleteMyAccount, getMyProfile } from "./profile";

const user = { id: "00000000-0000-0000-0000-000000000001" };

// Which sign-out scopes getMyProfile asked for, across the stub clients in a test.
let signOutScopes: string[] = [];
beforeEach(() => {
  signOutScopes = [];
});

/** Just enough of a Supabase client for getMyProfile. */
function stubClient(
  auth: { user: typeof user | null; error: Error | null },
  row: { username: string | null } | null = null,
): ScreenbuffClient {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: row && { id: user.id, ...row }, error: null }),
  };
  return {
    auth: {
      getUser: async () => ({ data: { user: auth.user }, error: auth.error }),
      signOut: async (options?: { scope?: string }) => {
        signOutScopes.push(options?.scope ?? "global");
        return { error: null };
      },
    },
    from: () => query,
  } as unknown as ScreenbuffClient;
}

describe("getMyProfile", () => {
  it("throws when the check fails (no connection), instead of saying nobody is signed in", async () => {
    const offline = new AuthRetryableFetchError("Failed to fetch", 0);
    await expect(getMyProfile(stubClient({ user: null, error: offline }))).rejects.toBe(offline);
  });

  it("returns null when nobody is signed in", async () => {
    const missing = new AuthSessionMissingError();
    expect(await getMyProfile(stubClient({ user: null, error: missing }))).toBeNull();
  });

  it.each(["user_not_found", "session_not_found"])(
    "treats %s (account deleted on another device) as signed out, and clears this device",
    async (code) => {
      const gone = new AuthApiError("User from sub claim in JWT does not exist", 403, code);
      expect(await getMyProfile(stubClient({ user: null, error: gone }))).toBeNull();
      expect(signOutScopes).toEqual(["local"]);
    },
  );

  it("still throws other auth errors from the server", async () => {
    const banned = new AuthApiError("User is banned", 403, "user_banned");
    await expect(getMyProfile(stubClient({ user: null, error: banned }))).rejects.toBe(banned);
  });

  it("returns the profile, with a null username before onboarding", async () => {
    const profile = await getMyProfile(stubClient({ user, error: null }, { username: null }));
    expect(profile).toMatchObject({ id: user.id, username: null });
  });
});

describe("deleteMyAccount", () => {
  const client = (error: { message: string } | null, calls: string[] = []) =>
    ({
      rpc: async (name: string) => {
        calls.push(name);
        return { data: null, error };
      },
    }) as unknown as ScreenbuffClient;

  it("says when a membership is still running, and cancels nothing itself", async () => {
    const calls: string[] = [];
    await expect(
      deleteMyAccount(client({ message: "active_membership" }, calls)),
    ).rejects.toBeInstanceOf(ActiveMembershipError);
    expect(calls).toEqual(["delete_my_account"]);
  });

  it("throws other errors as they are", async () => {
    const error = { message: "boom" };
    await expect(deleteMyAccount(client(error))).rejects.toBe(error);
    await expect(deleteMyAccount(client(null))).resolves.toBeUndefined();
  });
});
