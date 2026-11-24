import { AuthRetryableFetchError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { ScreenbuffClient } from "./client";
import { signOut } from "./session";

type Scope = "global" | "local" | undefined;

/** A client whose global sign-out does `globalResult`; records which scopes were tried. */
function stubClient(globalResult: { error: Error | null } | "throws") {
  const scopes: Scope[] = [];
  const client = {
    auth: {
      signOut: async (options?: { scope?: Scope }) => {
        const scope = options?.scope ?? "global";
        scopes.push(scope);
        if (scope === "local") return { error: null };
        if (globalResult === "throws") throw new Error("network down");
        return globalResult;
      },
    },
  } as unknown as ScreenbuffClient;
  return { client, scopes };
}

describe("signOut", () => {
  it("signs out everywhere when the server answers", async () => {
    const { client, scopes } = stubClient({ error: null });
    await signOut(client);
    expect(scopes).toEqual(["global"]);
  });

  it("still signs this device out when the server can't be reached", async () => {
    const { client, scopes } = stubClient({
      error: new AuthRetryableFetchError("Failed to fetch", 0),
    });
    await signOut(client);
    expect(scopes).toEqual(["global", "local"]);
  });

  it("still signs this device out when the request throws", async () => {
    const { client, scopes } = stubClient("throws");
    await expect(signOut(client)).resolves.toBeUndefined();
    expect(scopes).toEqual(["global", "local"]);
  });
});
