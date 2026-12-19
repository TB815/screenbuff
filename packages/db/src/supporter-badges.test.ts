import { describe, expect, it, vi } from "vitest";
import { getTitleReviews } from "./catalog";
import type { ScreenbuffClient } from "./client";
import { getFeed } from "./feed";
import { supporterIds } from "./supporter-badges";

/** A stand-in for the profiles lookup; `lookups` holds the ids each lookup asked about. */
function clientWith(supporters: string[], rpcRows: unknown[] = [], fail?: "answers" | "throws") {
  const lookups: string[][] = [];
  const from = vi.fn((table: string) => {
    if (fail === "throws") throw new Error("offline");
    expect(table).toBe("profiles");
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        expect([column, value]).toEqual(["supporter", true]);
        return query;
      },
      in: async (column: string, ids: string[]) => {
        expect(column).toBe("id");
        lookups.push(ids);
        return fail
          ? { data: null, error: { message: "boom" } }
          : { data: supporters.filter((s) => ids.includes(s)).map((id) => ({ id })), error: null };
      },
    };
    return query;
  });
  const rpc = vi.fn(async () => ({ data: rpcRows, error: null }));
  return { lookups, from, client: { from, rpc } as unknown as ScreenbuffClient };
}

describe("supporterIds", () => {
  it("asks once about each different person", async () => {
    const { client, lookups } = clientWith(["a"]);
    expect(await supporterIds(client, ["a", "b", "a"])).toEqual(new Set(["a"]));
    expect(lookups).toEqual([["a", "b"]]);
  });
  it("doesn't ask when there is nobody to ask about", async () => {
    const { client, from } = clientWith(["a"]);
    expect(await supporterIds(client, [])).toEqual(new Set());
    expect(from).not.toHaveBeenCalled();
  });
  it("shows no badges, rather than an error, when the lookup fails", async () => {
    expect(await supporterIds(clientWith(["a"], [], "answers").client, ["a"])).toEqual(new Set());
    expect(await supporterIds(clientWith(["a"], [], "throws").client, ["a"])).toEqual(new Set());
  });
});

describe("pages of results", () => {
  const review = (log_id: number, user_id: string) => ({ log_id, user_id });
  const activity = (key: string, actor_id: string) => ({
    kind: "logged",
    at: "2026-12-18T00:00:00Z",
    key,
    actor_id,
    title_id: null,
  });

  it("marks a title's reviews with one lookup", async () => {
    const { client, lookups } = clientWith(["a"], [review(1, "a"), review(2, "b"), review(3, "a")]);
    expect((await getTitleReviews(client, 5)).map((r) => r.supporter)).toEqual([true, false, true]);
    expect(lookups).toHaveLength(1);
  });
  it("marks the feed with one lookup", async () => {
    const { client, lookups } = clientWith(["b"], [activity("1", "a"), activity("2", "b")]);
    expect((await getFeed(client)).map((i) => i.actor.supporter)).toEqual([false, true]);
    expect(lookups).toHaveLength(1);
  });
  it("still shows the reviews and the feed when the lookup fails", async () => {
    const { client } = clientWith(["a"], [review(1, "a")], "answers");
    expect((await getTitleReviews(client, 5)).map((r) => r.supporter)).toEqual([false]);
    const feed = clientWith(["a"], [activity("1", "a")], "throws");
    expect((await getFeed(feed.client)).map((i) => i.actor.supporter)).toEqual([false]);
  });
});
