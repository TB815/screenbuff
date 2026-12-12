import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  getWrapped,
  getWrappedYears,
  WrappedError,
  wrappedAvailable,
  wrappedSlides,
  type Wrapped,
} from "./wrapped";

const full: Wrapped = {
  year: 2026,
  logged: 120,
  minutes: 24720,
  percentile: 12,
  top_genre: { name: "Drama", count: 40 },
  top_episode: { season: 3, episode: 7, name: "Hardhome", show: "Game of Thrones" },
  top_rated: { name: "Heat", rating: 5 },
};

describe("wrappedSlides", () => {
  it('says "1 movie or show logged" for a single log', () => {
    const [first] = wrappedSlides({ ...full, logged: 1 });
    expect(first?.value).toBe("1");
    expect(first?.label).toBe("movie or show logged");
  });
  it("builds the five slides with exact copy", () => {
    const slides = wrappedSlides(full);
    expect(slides).toEqual([
      {
        tone: "accent",
        overline: "Your 2026",
        value: "120",
        label: "movies and shows logged",
        sticker: "top 12%",
      },
      {
        tone: "surface",
        overline: "Time in the dark",
        value: "412h",
        label: "That's 17 full days.",
      },
      { tone: "sticker", overline: "Your top genre", value: "drama", label: "40 of them." },
      {
        tone: "surface",
        overline: "Your #1 episode",
        value: "S3 E7",
        label: "Hardhome, Game of Thrones",
      },
      {
        tone: "accent",
        overline: "That was your year",
        value: "encore",
        label: "Share it, then go watch something.",
        last: true,
      },
    ]);
  });
  it("uses the popcorn line under 48 hours and omits the sticker with no percentile", () => {
    const slides = wrappedSlides({ ...full, minutes: 47 * 60, percentile: null });
    expect(slides[0]).not.toHaveProperty("sticker");
    expect(slides[1]?.label).toBe("That's a lot of popcorn.");
    expect(slides[1]?.value).toBe("47h");
  });
  it("uses days = floor(hours / 24) at exactly 48 hours", () => {
    expect(wrappedSlides({ ...full, minutes: 48 * 60 })[1]?.label).toBe("That's 2 full days.");
  });
  it("drops slide 3 with no top genre", () => {
    const slides = wrappedSlides({ ...full, top_genre: null });
    expect(slides).toHaveLength(4);
    expect(slides.map((s) => s.overline)).not.toContain("Your top genre");
  });
  it("uses the show name alone when the episode has no name", () => {
    const slides = wrappedSlides({
      ...full,
      top_episode: { season: 1, episode: 2, name: null, show: "Severance" },
    });
    expect(slides[3]).toMatchObject({ value: "S1 E2", label: "Severance" });
  });
  it("falls back to top rated with no episode", () => {
    const slides = wrappedSlides({ ...full, top_episode: null });
    expect(slides[3]).toMatchObject({ overline: "Your top rated", value: "5★", label: "Heat" });
  });
  it("shows half stars", () => {
    const slides = wrappedSlides({
      ...full,
      top_episode: null,
      top_rated: { name: "Up", rating: 4.5 },
    });
    expect(slides[3]?.value).toBe("4.5★");
  });
  it("drops slide 4 with neither episode nor rating", () => {
    const slides = wrappedSlides({ ...full, top_episode: null, top_rated: null });
    expect(slides.map((s) => s.overline)).toEqual([
      "Your 2026",
      "Time in the dark",
      "Your top genre",
      "That was your year",
    ]);
    expect(slides.at(-1)?.last).toBe(true);
  });
  it("alternates tones among the slides that remain", () => {
    const tonesOf = (w: Wrapped) => wrappedSlides(w).map((s) => s.tone);
    const noNeighboursMatch = (tones: string[]) =>
      tones.every((tone, i) => i === 0 || tone !== tones[i - 1]);
    const full5 = tonesOf(full);
    expect(full5).toEqual(["accent", "surface", "sticker", "surface", "accent"]);
    const noGenre = tonesOf({ ...full, top_genre: null });
    expect(noGenre).toEqual(["accent", "surface", "sticker", "accent"]);
    const noFourth = tonesOf({ ...full, top_episode: null, top_rated: null });
    expect(noFourth).toEqual(["accent", "surface", "sticker", "accent"]);
    const neither = tonesOf({ ...full, top_genre: null, top_episode: null, top_rated: null });
    expect(neither).toEqual(["accent", "surface", "accent"]);
    for (const tones of [full5, noGenre, noFourth, neither]) {
      expect(noNeighboursMatch(tones)).toBe(true);
    }
  });
});

describe("wrappedAvailable", () => {
  it("opens on 1 December for everyone", () => {
    expect(wrappedAvailable(2026, "2026-11-30", false)).toBe(false);
    expect(wrappedAvailable(2026, "2026-12-01", false)).toBe(true);
  });
  it("lets staff in early, but never into the future", () => {
    expect(wrappedAvailable(2026, "2026-11-30", true)).toBe(true);
    expect(wrappedAvailable(2027, "2026-12-31", true)).toBe(false);
    expect(wrappedAvailable(2027, "2026-12-31", false)).toBe(false);
  });
  it("fails closed on a malformed date", () => {
    expect(wrappedAvailable(2026, "", false)).toBe(false);
    expect(wrappedAvailable(2025, "garbage", true)).toBe(false);
    expect(wrappedAvailable(2026, "2026-12", false)).toBe(false);
  });
  it("past years are always open", () => {
    expect(wrappedAvailable(2025, "2026-01-02", false)).toBe(true);
  });
});

function clientReturning(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as ScreenbuffClient, rpc };
}

describe("getWrapped", () => {
  it("returns the data", async () => {
    const { client, rpc } = clientReturning({ data: full, error: null });
    await expect(getWrapped(client, 2026)).resolves.toEqual(full);
    expect(rpc).toHaveBeenCalledWith("my_wrapped", { p_year: 2026 });
  });
  it("maps the database refusals", async () => {
    const a = clientReturning({ data: null, error: { message: "wrapped_not_ready" } });
    await expect(getWrapped(a.client, 2026)).rejects.toMatchObject({ reason: "not_ready" });
    const b = clientReturning({ data: null, error: { message: "no_logs" } });
    const err = await getWrapped(b.client, 2026).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WrappedError);
    expect((err as WrappedError).reason).toBe("no_logs");
  });
  it("rethrows other errors", async () => {
    const { client } = clientReturning({ data: null, error: { message: "boom" } });
    await expect(getWrapped(client, 2026)).rejects.not.toBeInstanceOf(WrappedError);
  });
});

describe("getWrappedYears", () => {
  it("returns the years", async () => {
    const { client } = clientReturning({ data: [2026, 2025], error: null });
    await expect(getWrappedYears(client)).resolves.toEqual([2026, 2025]);
  });
  it("returns an empty list for null", async () => {
    const { client } = clientReturning({ data: null, error: null });
    await expect(getWrappedYears(client)).resolves.toEqual([]);
  });
});
