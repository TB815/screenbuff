import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import { getWatchlist } from "./watchlist";
import { getWhereToWatch, whereToWatchGroups, type WhereToWatchRow } from "./where-to-watch";

const row = (over: Partial<WhereToWatchRow>): WhereToWatchRow => ({
  providerId: 1,
  providerName: "Netflix",
  kind: "stream",
  displayPriority: 1,
  mine: false,
  ...over,
});

describe("whereToWatchGroups", () => {
  it("groups mine, streaming, rent or buy", () => {
    expect(
      whereToWatchGroups([
        row({ providerId: 9, providerName: "Max", displayPriority: 5 }),
        row({ providerId: 8, providerName: "Netflix", mine: true }),
        row({ providerId: 15, providerName: "Hulu", displayPriority: 3 }),
        row({ providerId: 2, providerName: "Apple TV", kind: "rent", displayPriority: 4 }),
        row({ providerId: 10, providerName: "Amazon Video", kind: "buy", displayPriority: 2 }),
      ]),
    ).toEqual({
      mine: ["Netflix"],
      streaming: ["Hulu", "Max"],
      rentOrBuy: ["Amazon Video", "Apple TV"],
    });
  });

  it("groups dedupe", () => {
    expect(
      whereToWatchGroups([
        row({ providerId: 2, providerName: "Apple TV", kind: "rent", displayPriority: 4 }),
        row({ providerId: 2, providerName: "Apple TV", kind: "buy", displayPriority: 4 }),
        row({ providerId: 350, providerName: "Apple TV", kind: "buy", displayPriority: 6 }),
        row({ providerId: 9, providerName: "Max", displayPriority: 5 }),
        row({ providerId: 1899, providerName: "Max", displayPriority: 7 }),
      ]),
    ).toEqual({ mine: [], streaming: ["Max"], rentOrBuy: ["Apple TV"] });
  });

  it("mine never repeats in streaming", () => {
    expect(
      whereToWatchGroups([
        row({ providerId: 8, providerName: "Netflix", mine: true }),
        row({ providerId: 1796, providerName: "Netflix", displayPriority: 2 }),
      ]),
    ).toEqual({ mine: ["Netflix"], streaming: [], rentOrBuy: [] });
  });

  it("empty", () => {
    expect(whereToWatchGroups([])).toEqual({ mine: [], streaming: [], rentOrBuy: [] });
  });
});

describe("getWhereToWatch", () => {
  it("maps the RPC rows", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          provider_id: 8,
          provider_name: "Netflix",
          kind: "stream",
          display_priority: 1,
          mine: true,
        },
      ],
      error: null,
    });
    const rows = await getWhereToWatch({ rpc } as unknown as ScreenbuffClient, 42);
    expect(rpc).toHaveBeenCalledWith("where_to_watch", { p_title: 42 });
    expect(rows).toEqual([
      { providerId: 8, providerName: "Netflix", kind: "stream", displayPriority: 1, mine: true },
    ]);
  });

  it("throws the error", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("boom") });
    await expect(getWhereToWatch({ rpc } as unknown as ScreenbuffClient, 1)).rejects.toThrow(
      "boom",
    );
  });
});

describe("getWatchlist onMyServices", () => {
  it("getWatchlist onMyServices keeps RPC order", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        { added_at: "2026-12-02T00:00:00+00:00", title_id: 7 },
        { added_at: "2026-12-01T00:00:00+00:00", title_id: 3 },
      ],
      error: null,
    });
    const card = (id: number) => ({
      id,
      media_type: "movie",
      tmdb_id: id * 10,
      name: `T${id}`,
      slug: `t${id}`,
      poster_path: null,
      release_date: null,
    });
    const inFn = vi.fn().mockResolvedValue({ data: [card(3), card(7)], error: null });
    const select = vi.fn(() => ({ in: inFn }));
    const from = vi.fn(() => ({ select }));
    const client = { rpc, from } as unknown as ScreenbuffClient;
    const cards = await getWatchlist(client, "ignored", {
      onMyServices: true,
      limit: 20,
      before: { addedAt: "2026-12-03T00:00:00+00:00", titleId: 99 },
    });
    expect(rpc).toHaveBeenCalledWith("get_watchlist_on_my_services", {
      p_limit: 20,
      p_before_added_at: "2026-12-03T00:00:00+00:00",
      p_before_title: 99,
    });
    expect(inFn).toHaveBeenCalledWith("id", [7, 3]);
    expect(cards.map((c) => [c.id, c.addedAt])).toEqual([
      [7, "2026-12-02T00:00:00+00:00"],
      [3, "2026-12-01T00:00:00+00:00"],
    ]);
  });

  it("returns nothing without a second query when nothing matches", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const from = vi.fn();
    const cards = await getWatchlist({ rpc, from } as unknown as ScreenbuffClient, "x", {
      onMyServices: true,
    });
    expect(cards).toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });
});
