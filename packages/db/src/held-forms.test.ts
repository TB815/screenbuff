// Forms must never open blank because the sign-in couldn't be read: saving would then erase words that
// are waiting to be checked. Every read that fills a form throws instead, and the form shows its load
// error. Ordinary pages carry on without the held words.
import { describe, expect, it, vi } from "vitest";
import { getMyHeldText, kickChecks, readWithHeld, withMyHeldProfile } from "./checks";
import type { ScreenbuffClient } from "./client";
import { getList } from "./lists";
import { getMyLogsForTitle, saveLog } from "./logs";
import type { Profile } from "./profile";
import { getProfileAccess } from "./profile-access";
import { getTop5 } from "./top5";

const refreshFailed = Object.assign(new Error("fetch failed"), {
  name: "AuthRetryableFetchError",
});

/** Like supabase-js when a sign-in can't be refreshed: no session, and the error beside it. */
function brokenSignIn(error: Error | null = refreshFailed) {
  const invoke = vi.fn();
  const from = vi.fn(() => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "update", "limit"]) b[m] = () => b;
    const profile = { id: "me", username: "ann", display_name: null, bio: null, picks: [] };
    b.single = b.maybeSingle = async () => ({ data: profile, error: null });
    b.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
    return b;
  });
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error }),
      getUser: async () => ({ data: { user: null }, error }),
    },
    rpc: async () => ({ data: "self", error: null }),
    functions: { invoke },
    from,
  } as unknown as ScreenbuffClient;
  return { client, from, invoke };
}
const profile = { id: "me", username: "ann", display_name: null, bio: null } as unknown as Profile;

describe("forms, when the sign-in can't be read", () => {
  it("Top 5 editor: getTop5 throws", async () => {
    await expect(getTop5(brokenSignIn().client, 1)).rejects.toBe(refreshFailed);
  });
  it("profile settings: withMyHeldProfile throws", async () => {
    await expect(withMyHeldProfile(brokenSignIn().client, profile)).rejects.toBe(refreshFailed);
  });
  it("log form: getMyLogsForTitle throws", async () => {
    await expect(getMyLogsForTitle(brokenSignIn().client, 1)).rejects.toBe(refreshFailed);
  });
  it("list notes: getList throws", async () => {
    await expect(getList(brokenSignIn().client, 1)).rejects.toBe(refreshFailed);
  });
  it("log form, opened again after a save: saveLog throws before it saves", async () => {
    const { client, from } = brokenSignIn();
    const input = { titleId: 1, kind: "movie", rating: 4, watchedOn: "2026-12-01" };
    await expect(saveLog(client, input as Parameters<typeof saveLog>[1], 5)).rejects.toBe(
      refreshFailed,
    );
    expect(from).not.toHaveBeenCalled();
  });
  it("throws too when there is simply no sign-in", async () => {
    const { client } = brokenSignIn(null);
    await expect(getTop5(client, 1)).rejects.toThrow("not_authenticated");
    await expect(withMyHeldProfile(client, profile)).rejects.toThrow("not_authenticated");
  });
});

describe("ordinary pages, when the sign-in can't be read", () => {
  it("read without held words", async () => {
    const { client } = brokenSignIn();
    const read = vi.fn(async () => ({ data: [], error: null }));
    await readWithHeld(client, read);
    expect(read.mock.calls).toEqual([[false]]);
    expect(await getMyHeldText(client, { kind: "idea", ids: [1] })).toEqual([]);
  });
  it("still open your own profile", async () => {
    const access = await getProfileAccess(brokenSignIn().client, "ann", "me");
    expect(access?.profile.held).toEqual({ displayName: null, bio: null });
  });
  it("and waking the checks stays silent", async () => {
    const { client, invoke } = brokenSignIn();
    kickChecks(client);
    await new Promise((r) => setTimeout(r, 0));
    expect(invoke).not.toHaveBeenCalled();
  });
});
