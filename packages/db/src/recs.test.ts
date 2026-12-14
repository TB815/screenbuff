import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  getHiddenPicks,
  getMoreLikeThis,
  getMyPicks,
  getRecsStats,
  kickPicks,
  markPick,
  pickReason,
  picksLimit,
  tapPick,
  unmarkPick,
  watchLabel,
  winRateText,
  type RecPick,
} from "./recs";

function pick(over: Partial<RecPick>): RecPick {
  return {
    title: {
      id: 1,
      media_type: "movie",
      tmdb_id: 10,
      name: "Oldboy",
      slug: "oldboy",
      poster_path: null,
      release_date: "2003-11-21",
    },
    anchor: { id: 2, name: "Breaking Bad", mediaType: "tv", tmdbId: 1396 },
    reasonKind: "because",
    feeling: null,
    differences: [],
    watch: null,
    ...over,
  };
}

describe("pickReason", () => {
  it("because", () => {
    expect(pickReason(pick({}))).toBe("Because you loved Breaking Bad");
  });
  it("feeling with a difference", () => {
    expect(
      pickReason(
        pick({ reasonKind: "feeling", feeling: "slow-burn revenge", differences: ["media:movie"] }),
      ),
    ).toBe("Same slow-burn revenge as Breaking Bad, as a film");
  });
  it("difference with two phrases", () => {
    expect(
      pickReason(pick({ reasonKind: "difference", differences: ["country:KR", "decade:1990"] })),
    ).toBe("Like Breaking Bad, but from South Korea and from the 1990s");
  });
  it("other phrases", () => {
    expect(
      pickReason(pick({ reasonKind: "difference", differences: ["media:tv", "language:ko"] })),
    ).toBe("Like Breaking Bad, but as a series and in Korean");
    expect(pickReason(pick({ reasonKind: "difference", differences: ["genre"] }))).toBe(
      "Like Breaking Bad, but in a different genre",
    );
  });
  it("popular", () => {
    expect(pickReason(pick({ reasonKind: "popular", anchor: null }))).toBe("Popular right now");
  });
  it("drops unknown country or language codes", () => {
    expect(
      pickReason(pick({ reasonKind: "difference", differences: ["country:ZZ", "decade:1990"] })),
    ).toBe("Like Breaking Bad, but from the 1990s");
  });
  it("falls back to because when no phrase is left", () => {
    expect(
      pickReason(pick({ reasonKind: "difference", differences: ["country:ZZ", "language:xx"] })),
    ).toBe("Because you loved Breaking Bad");
    expect(pickReason(pick({ reasonKind: "feeling", feeling: "x", differences: [] }))).toBe(
      "Because you loved Breaking Bad",
    );
  });
});

describe("watchLabel", () => {
  it("words each kind", () => {
    expect(watchLabel({ providerName: "Netflix", kind: "stream", mine: true })).toBe("On Netflix");
    expect(watchLabel({ providerName: "Netflix", kind: "stream", mine: false })).toBe("On Netflix");
    expect(watchLabel({ providerName: "Apple TV", kind: "rent", mine: false })).toBe(
      "Rent on Apple TV",
    );
    expect(watchLabel({ providerName: "Apple TV", kind: "buy", mine: false })).toBe(
      "Buy on Apple TV",
    );
    expect(watchLabel(null)).toBe("Not streaming");
  });
});

describe("winRateText", () => {
  it("shows a dash with nothing decided, else a whole percent", () => {
    expect(winRateText({ wins: 0, misses: 0 })).toBe("—");
    expect(winRateText({ wins: 1, misses: 2 })).toBe("33%");
    expect(winRateText({ wins: 2, misses: 1 })).toBe("67%");
    expect(winRateText({ wins: 5, misses: 7 })).toBe("42%");
  });
});

describe("picksLimit", () => {
  it("asks for all 20 bold picks, and the default 10 on Home", () => {
    expect(picksLimit("bold")).toBe(20);
    expect(picksLimit("home")).toBeUndefined();
  });
});

describe("getMyPicks", () => {
  it("maps the RPC JSON", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        row: "safe",
        needs_build: true,
        picks: [
          {
            title_id: 1,
            media_type: "movie",
            tmdb_id: 10,
            name: "Oldboy",
            slug: "oldboy",
            poster_path: "/p.jpg",
            release_date: "2003-11-21",
            anchor: { title_id: 2, name: "Breaking Bad", media_type: "tv", tmdb_id: 1396 },
            reason_kind: "feeling",
            feeling: "slow-burn revenge",
            differences: ["media:movie"],
            watch: { provider_name: "Netflix", kind: "stream", mine: true },
          },
          {
            title_id: 3,
            media_type: "tv",
            tmdb_id: 11,
            name: "X",
            slug: "x",
            poster_path: null,
            release_date: null,
            anchor: null,
            reason_kind: "popular",
            feeling: null,
            differences: [],
            watch: null,
          },
        ],
      },
      error: null,
    });
    const client = { rpc } as unknown as ScreenbuffClient;
    const result = await getMyPicks(client, "home", 5);
    expect(rpc).toHaveBeenCalledWith("get_my_picks", { p_row: "home", p_limit: 5 });
    expect(result.row).toBe("safe");
    expect(result.needsBuild).toBe(true);
    expect(result.picks[0]).toEqual({
      title: {
        id: 1,
        media_type: "movie",
        tmdb_id: 10,
        name: "Oldboy",
        slug: "oldboy",
        poster_path: "/p.jpg",
        release_date: "2003-11-21",
      },
      anchor: { id: 2, name: "Breaking Bad", mediaType: "tv", tmdbId: 1396 },
      reasonKind: "feeling",
      feeling: "slow-burn revenge",
      differences: ["media:movie"],
      watch: { providerName: "Netflix", kind: "stream", mine: true },
    });
    expect(result.picks[1]?.anchor).toBeNull();
    expect(result.picks[1]?.watch).toBeNull();
  });

  it("omits the limit when not given, and throws on errors", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("boom") });
    const client = { rpc } as unknown as ScreenbuffClient;
    await expect(getMyPicks(client, "bold")).rejects.toThrow("boom");
    expect(rpc).toHaveBeenCalledWith("get_my_picks", { p_row: "bold" });
  });
});

describe("marks and taps", () => {
  it("calls the RPCs", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const client = { rpc } as unknown as ScreenbuffClient;
    await markPick(client, 4, "already_seen");
    expect(rpc).toHaveBeenCalledWith("mark_pick", { p_title: 4, p_mark: "already_seen" });
    await unmarkPick(client, 4);
    expect(rpc).toHaveBeenCalledWith("unmark_pick", { p_title: 4 });
    await tapPick(client, 4, "bold");
    expect(rpc).toHaveBeenCalledWith("tap_pick", { p_title: 4, p_row: "bold" });
  });

  it("does nothing for popular taps", async () => {
    const rpc = vi.fn();
    await tapPick({ rpc } as unknown as ScreenbuffClient, 4, "popular");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never throws on a tap", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(
      tapPick({ rpc } as unknown as ScreenbuffClient, 4, "safe"),
    ).resolves.toBeUndefined();
  });

  it("throws when a mark fails", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error("nope") });
    await expect(
      markPick({ rpc } as unknown as ScreenbuffClient, 4, "not_interested"),
    ).rejects.toThrow("nope");
  });
});

describe("getHiddenPicks and getMoreLikeThis", () => {
  it("maps hidden rows", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          title_id: 1,
          media_type: "movie",
          tmdb_id: 10,
          name: "Oldboy",
          slug: "oldboy",
          poster_path: null,
          release_date: "2003-11-21",
          mark: "not_interested",
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
      error: null,
    });
    const rows = await getHiddenPicks({ rpc } as unknown as ScreenbuffClient);
    expect(rows).toEqual([
      {
        title: {
          id: 1,
          media_type: "movie",
          tmdb_id: 10,
          name: "Oldboy",
          slug: "oldboy",
          poster_path: null,
          release_date: "2003-11-21",
        },
        mark: "not_interested",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ]);
  });

  it("maps more like this to title cards", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          title_id: 1,
          media_type: "movie",
          tmdb_id: 10,
          name: "A",
          slug: "a",
          poster_path: null,
          release_date: null,
        },
      ],
      error: null,
    });
    const cards = await getMoreLikeThis({ rpc } as unknown as ScreenbuffClient, 9);
    expect(rpc).toHaveBeenCalledWith("more_like_this", { p_title: 9 });
    expect(cards).toEqual([
      {
        id: 1,
        media_type: "movie",
        tmdb_id: 10,
        name: "A",
        slug: "a",
        poster_path: null,
        release_date: null,
      },
    ]);
  });
});

describe("getRecsStats", () => {
  it("returns the RPC JSON", async () => {
    const counts = {
      shown: 1,
      tapped: 0,
      not_interested: 0,
      already_seen: 0,
      wins: 0,
      misses: 0,
      still_open: 1,
    };
    const data = { safe: { "30": counts, "90": counts }, bold: { "30": counts, "90": counts } };
    const rpc = vi.fn().mockResolvedValue({ data, error: null });
    expect(await getRecsStats({ rpc } as unknown as ScreenbuffClient)).toEqual(data);
  });
});

describe("kickPicks", () => {
  const withInvoke = (invoke: unknown) =>
    ({ functions: { invoke } }) as unknown as ScreenbuffClient;

  it("returns built", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { state: "built", built: 10 }, error: null });
    expect(await kickPicks(withInvoke(invoke))).toBe("built");
    expect(invoke).toHaveBeenCalledWith("recs", { body: {} });
  });

  it("returns recent on a 429", async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ state: "recent" }), { status: 429 }) },
    });
    expect(await kickPicks(withInvoke(invoke))).toBe("recent");
  });

  it("returns recent when the answer says recent", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { state: "recent" }, error: null });
    expect(await kickPicks(withInvoke(invoke))).toBe("recent");
  });

  it("returns failed on other errors and on throws", async () => {
    const bad = vi.fn().mockResolvedValue({
      data: null,
      error: { context: new Response("x", { status: 500 }) },
    });
    expect(await kickPicks(withInvoke(bad))).toBe("failed");
    const noContext = vi.fn().mockResolvedValue({ data: null, error: new Error("offline") });
    expect(await kickPicks(withInvoke(noContext))).toBe("failed");
    const thrown = vi.fn().mockRejectedValue(new Error("offline"));
    expect(await kickPicks(withInvoke(thrown))).toBe("failed");
  });
});
