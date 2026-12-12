import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  formatHours,
  genreBars,
  getProfileStats,
  movieTvBars,
  ratingBuckets,
  statsViewData,
  type ProfileStats,
} from "./stats";

const stats: ProfileStats = {
  films: 3,
  shows: 2,
  episodes: 10,
  minutes: { movies: 600, tv: 300 },
  ratings: [0, 0, 1, 0, 2, 0, 3, 0, 0, 4],
  genres: [
    { name: "Drama", count: 5 },
    { name: "Comedy", count: 2 },
  ],
  actors: [],
  directors: [],
  months: null,
  years: [2026],
};

function clientReturning(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as ScreenbuffClient, rpc };
}

describe("formatHours", () => {
  it("formats whole hours, rounding down", () => {
    expect(formatHours(0)).toBe("0h");
    expect(formatHours(59)).toBe("<1h");
    expect(formatHours(60)).toBe("1h");
    expect(formatHours(24720)).toBe("412h");
    expect(formatHours(1_234_567)).toBe("20,576h");
  });
  it("never shows NaN or negatives", () => {
    expect(formatHours(Number.NaN)).toBe("0h");
    expect(formatHours(-5)).toBe("0h");
  });
});

describe("chart helpers", () => {
  it("ratingBuckets gives ten counts", () => {
    expect(ratingBuckets(stats)).toEqual([0, 0, 1, 0, 2, 0, 3, 0, 0, 4]);
  });
  it("ratingBuckets pads or trims to ten", () => {
    expect(ratingBuckets({ ...stats, ratings: [1, 2] })).toHaveLength(10);
    expect(ratingBuckets({ ...stats, ratings: Array(12).fill(1) })).toHaveLength(10);
  });
  it("genreBars maps genres to label and value", () => {
    expect(genreBars(stats)).toEqual([
      { label: "Drama", value: 5 },
      { label: "Comedy", value: 2 },
    ]);
  });
  it("movieTvBars uses hours, rounded up so a little time is never 0", () => {
    expect(movieTvBars({ ...stats, minutes: { movies: 30, tv: 0 } })).toEqual([
      { label: "Movies", value: 1 },
      { label: "TV", value: 0 },
    ]);
    expect(movieTvBars(stats)).toEqual([
      { label: "Movies", value: 10 },
      { label: "TV", value: 5 },
    ]);
  });
});

describe("getProfileStats", () => {
  it("passes the username and year", async () => {
    const { client, rpc } = clientReturning({ data: stats, error: null });
    await expect(getProfileStats(client, "ann", 2026)).resolves.toEqual(stats);
    expect(rpc).toHaveBeenCalledWith("profile_stats", { p_username: "ann", p_year: 2026 });
  });
  it("omits the year for all time", async () => {
    const { client, rpc } = clientReturning({ data: stats, error: null });
    await getProfileStats(client, "ann");
    expect(rpc).toHaveBeenCalledWith("profile_stats", { p_username: "ann" });
  });
  it("returns null when hidden or missing (42501)", async () => {
    const { client } = clientReturning({
      data: null,
      error: { code: "42501", message: "insufficient_privilege" },
    });
    await expect(getProfileStats(client, "ghost")).resolves.toBeNull();
  });
  it("throws other errors", async () => {
    const { client } = clientReturning({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(getProfileStats(client, "ann")).rejects.toBeTruthy();
  });
});

describe("statsViewData", () => {
  it("turns the stats into what the Stats screen draws, the same on the website and the phone", () => {
    const data = statsViewData({
      ...stats,
      actors: [{ id: 1, name: "Ana Reyes", count: 3 }],
      directors: [{ id: 2, name: "Lee Park", count: 2 }],
    });
    expect(data).toEqual({
      films: 3,
      shows: 2,
      hours: "15h",
      ratingCounts: ratingBuckets(stats),
      genres: [
        { label: "Drama", value: 5 },
        { label: "Comedy", value: 2 },
      ],
      actors: [{ label: "Ana Reyes", value: 3 }],
      directors: [{ label: "Lee Park", value: 2 }],
      movieTv: movieTvBars(stats),
      months: null,
    });
  });
});
