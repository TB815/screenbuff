import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import { groupByMonth } from "./format";
import type { TitleCard } from "./logs";
import {
  favoriteFromResult,
  favoritesCountLabel,
  favoritesFromSaved,
  finishSetup,
  savePickedFavorites,
  toggleFavorite,
  MAJOR_SERVICE_IDS,
  serviceGroups,
  toggleService,
  type FavoritePick,
} from "./setup";

const movie = (n: number): FavoritePick => ({
  mediaType: "movie",
  tmdbId: n,
  name: `Movie ${n}`,
  posterPath: null,
});
const show = (n: number): FavoritePick => ({ ...movie(n), mediaType: "tv", name: `Show ${n}` });

describe("toggleFavorite", () => {
  it("picks, then un-picks", () => {
    const once = toggleFavorite([], movie(1));
    expect(once.picks).toEqual([movie(1)]);
    expect(toggleFavorite(once.picks, movie(1)).picks).toEqual([]);
  });
  it("tells movies and shows with the same TMDB id apart", () => {
    expect(toggleFavorite([movie(1)], show(1)).picks).toHaveLength(2);
  });
  it("stops at five of each kind, with a notice", () => {
    const five = [1, 2, 3, 4, 5].map(movie);
    expect(toggleFavorite(five, movie(6))).toEqual({
      picks: five,
      notice: "You can pick up to 5 movies.",
    });
    expect(toggleFavorite([1, 2, 3, 4, 5].map(show), show(6)).notice).toBe(
      "You can pick up to 5 shows.",
    );
    expect(toggleFavorite(five, show(6)).picks).toHaveLength(6);
  });
});

describe("favorite picks", () => {
  it("come from search results and saved favorites", () => {
    expect(
      favoriteFromResult({
        kind: "title",
        media_type: "tv",
        tmdb_id: 7,
        name: "Harbor Lights",
        year: 2025,
        image_path: "/p.jpg",
      }),
    ).toEqual({ mediaType: "tv", tmdbId: 7, name: "Harbor Lights", posterPath: "/p.jpg" });
    const card = (id: number, media_type: string): TitleCard =>
      ({ id, media_type, tmdb_id: id * 10, name: `T${id}`, poster_path: null }) as TitleCard;
    expect(favoritesFromSaved({ movie: [card(1, "movie")], tv: [card(2, "tv")] })).toEqual([
      { mediaType: "movie", tmdbId: 10, titleId: 1, name: "T1", posterPath: null },
      { mediaType: "tv", tmdbId: 20, titleId: 2, name: "T2", posterPath: null },
    ]);
  });
  it("count each kind", () => {
    expect(favoritesCountLabel([movie(1), show(2), show(3)])).toBe("Movies 1 of 5 · Shows 2 of 5");
  });
});

function fakeClient(ensure: (tmdbId: number) => unknown) {
  const rpc = vi.fn().mockResolvedValue({ error: null });
  const invoke = vi.fn((_name: string, { body }: { body: { tmdb_id: number } }) =>
    Promise.resolve({ data: ensure(body.tmdb_id), error: null }),
  );
  return { client: { rpc, functions: { invoke } } as unknown as ScreenbuffClient, rpc, invoke };
}

describe("savePickedFavorites", () => {
  it("stores searched titles first, then saves each list in pick order", async () => {
    const { client, rpc } = fakeClient((tmdbId) => ({ status: "ok", title_id: tmdbId + 1000 }));
    await savePickedFavorites(client, [show(5), { ...movie(1), titleId: 42 }, movie(2)]);
    expect(rpc).toHaveBeenCalledWith("save_favorites", {
      p_media_type: "movie",
      p_title_ids: [42, 1002],
    });
    expect(rpc).toHaveBeenCalledWith("save_favorites", {
      p_media_type: "tv",
      p_title_ids: [1005],
    });
  });
  it("fails, saving nothing, when a title can't be stored", async () => {
    const { client, rpc } = fakeClient(() => ({ status: "unavailable" }));
    await expect(savePickedFavorites(client, [movie(1)])).rejects.toThrow("ensure_unavailable");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("finishSetup", () => {
  it("saves services on Done, then finishes setup", async () => {
    const { client, rpc } = fakeClient(() => null);
    await finishSetup(client, [900001], false);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual([
      "set_streaming_services",
      "complete_onboarding",
    ]);
  });
  it("only finishes setup on Skip", async () => {
    const { client, rpc } = fakeClient(() => null);
    await finishSetup(client, null, false);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["complete_onboarding"]);
  });
  it("says setup was just completed the first time only", async () => {
    const { client } = fakeClient(() => null);
    expect(await finishSetup(client, [900001], false)).toEqual({ completedNow: true });
    // Already set up (back on this screen later): pressing Done saves, but isn't a new completion.
    expect(await finishSetup(client, [900001], true)).toEqual({ completedNow: false });
    expect(await finishSetup(client, null, true)).toEqual({ completedNow: false });
  });
});

describe("toggleService", () => {
  it("adds and removes a service", () => {
    expect(toggleService([1], 2)).toEqual([1, 2]);
    expect(toggleService([1, 2], 1)).toEqual([2]);
  });
});

describe("serviceGroups", () => {
  const p = (id: number, name: string, display_priority: number | null = 50) => ({
    id,
    name,
    display_priority,
  });
  // A small slice of the real TMDB list: majors, a channel variant, and a niche service.
  const providers = [
    p(2285, "JustWatch TV Free", 11),
    p(15, "Hulu", 10),
    p(8, "Netflix", 3),
    p(582, "Paramount+ Amazon Channel", 32),
    p(99, "Shudder", 60),
    p(9, "Amazon Prime Video", 7),
  ];

  it("shows the major services first, in the major-services order", () => {
    const { featured } = serviceGroups(providers, [], "");
    expect(featured.map((s) => s.id)).toEqual([8, 9, 15]);
  });
  it("keeps the major list short", () => {
    expect(MAJOR_SERVICE_IDS.length).toBeLessThanOrEqual(15);
    expect(new Set(MAJOR_SERVICE_IDS).size).toBe(MAJOR_SERVICE_IDS.length);
  });
  it("always shows services someone already picked, even niche ones", () => {
    const { featured } = serviceGroups(providers, [99], "");
    expect(featured.map((s) => s.id)).toEqual([8, 9, 15, 99]);
  });
  it("shows nothing under More until someone searches", () => {
    expect(serviceGroups(providers, [], "").more).toEqual([]);
    expect(serviceGroups(providers, [], "   ").more).toEqual([]);
  });
  it("searches the rest by name, ignoring case, sorted A to Z", () => {
    const { more } = serviceGroups(providers, [], "a");
    // Everything not already featured whose name has an "a".
    expect(more.map((s) => s.name)).toEqual(["JustWatch TV Free", "Paramount+ Amazon Channel"]);
    expect(serviceGroups(providers, [], "SHUD").more.map((s) => s.id)).toEqual([99]);
  });
  it("with no major services at all (test data), features the top ones by TMDB priority", () => {
    const local = [p(3, "Reelhouse", 30), p(1, "Lantern+", 10), p(2, "Orbit", 20)];
    expect(serviceGroups(local, [], "").featured.map((s) => s.name)).toEqual([
      "Lantern+",
      "Orbit",
      "Reelhouse",
    ]);
  });
});

describe("groupByMonth", () => {
  it("groups entries under their month, keeping the order", () => {
    const groups = groupByMonth([
      { id: 1, watched_on: "2026-11-20" },
      { id: 2, watched_on: "2026-11-02" },
      { id: 3, watched_on: "2026-10-31" },
    ]);
    expect(groups.map((g) => [g.month, g.entries.map((e) => e.id)])).toEqual([
      ["November 2026", [1, 2]],
      ["October 2026", [3]],
    ]);
  });
});
