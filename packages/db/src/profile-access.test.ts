import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import { getProfileAccess } from "./profile-access";

vi.mock("./profile", () => ({
  getProfileByUsername: async () => ({ id: "p1", username: "ann", is_private: false }),
}));
vi.mock("./social", () => ({
  canSeeProfile: (_state: string, isPrivate: boolean) => !isPrivate,
  getFollowState: async () => "none",
}));

function clientWith(result: { data: unknown; error: { code?: string; message: string } | null }) {
  return {
    rpc: async () => result,
    auth: { getSession: async () => ({ data: { session: null }, error: null }) },
  } as unknown as ScreenbuffClient;
}

describe("getProfileAccess before the database update lands", () => {
  const missing = (code: string) => clientWith({ data: null, error: { code, message: "missing" } });

  it("treats a missing profile_relationship (PGRST202) as an ordinary profile", async () => {
    const access = await getProfileAccess(missing("PGRST202"), "ann", "someone-else");
    expect(access?.relationship).toBe("ok");
    expect(access?.canSee).toBe(true);
  });

  it("treats a missing function (42883) as your own page when you are the owner", async () => {
    const access = await getProfileAccess(missing("42883"), "ann", "p1");
    expect(access?.relationship).toBe("self");
  });

  it("still throws any other database error", async () => {
    const client = clientWith({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(getProfileAccess(client, "ann", null)).rejects.toMatchObject({ message: "boom" });
  });

  it("uses the database answer when the function exists", async () => {
    const access = await getProfileAccess(
      clientWith({ data: "blocked_by_me", error: null }),
      "ann",
      "x",
    );
    expect(access?.relationship).toBe("blocked_by_me");
    expect(access?.canSee).toBe(false);
  });
});
