import { describe, expect, it } from "vitest";
import {
  diaryDay,
  formatRuntime,
  likeCountLabel,
  localToday,
  monthHeading,
  ratingCountLabel,
  timeAgo,
  titleMetaLine,
  watchedLabel,
  yearOf,
} from "./format";

describe("yearOf", () => {
  it("takes the year from an ISO date", () => {
    expect(yearOf("2026-03-01")).toBe(2026);
  });
  it("is null without a date", () => {
    expect(yearOf(null)).toBeNull();
    expect(yearOf("")).toBeNull();
  });
});

describe("formatRuntime", () => {
  it("writes hours and minutes", () => {
    expect(formatRuntime(104)).toBe("1h 44m");
    expect(formatRuntime(120)).toBe("2h");
    expect(formatRuntime(45)).toBe("45m");
  });
  it("is null when unknown", () => {
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
  });
});

describe("titleMetaLine", () => {
  it("joins year, runtime and certification, skipping blanks", () => {
    expect(
      titleMetaLine({ release_date: "2026-03-01", runtime_minutes: 104, certification: "PG-13" }),
    ).toBe("2026 · 1h 44m · PG-13");
    expect(titleMetaLine({ release_date: null, runtime_minutes: 45, certification: null })).toBe(
      "45m",
    );
  });
});

describe("ratingCountLabel", () => {
  it("counts ratings in plain words", () => {
    expect(ratingCountLabel(0)).toBe("No ratings yet");
    expect(ratingCountLabel(1)).toBe("1 rating");
    expect(ratingCountLabel(12345)).toBe("12,345 ratings");
  });
});

describe("watchedLabel", () => {
  it("reads like the design: Watched Mar 2", () => {
    expect(watchedLabel("2026-03-02")).toBe("Watched Mar 2");
  });
});

describe("diary dates", () => {
  it("uses the device calendar for today", () => {
    expect(localToday(new Date(2026, 10, 5, 23, 30))).toBe("2026-11-05");
  });
  it("splits a date into day and weekday without shifting it", () => {
    expect(diaryDay("2026-11-02")).toEqual({ day: "2", weekday: "Mon" });
  });
  it("names the month", () => {
    expect(monthHeading("2026-11-02")).toBe("November 2026");
  });
});

describe("timeAgo", () => {
  const now = new Date(2026, 10, 26, 12, 0);
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  it("counts minutes, hours and days", () => {
    expect(timeAgo(ago(20_000), now)).toBe("now");
    expect(timeAgo(ago(5 * 60_000), now)).toBe("5m");
    expect(timeAgo(ago(3 * 3_600_000), now)).toBe("3h");
    expect(timeAgo(ago(2 * 86_400_000), now)).toBe("2d");
  });
  it("shows the date after a week, with the year when it isn't this year", () => {
    expect(timeAgo(new Date(2026, 2, 2, 9).toISOString(), now)).toBe("Mar 2");
    expect(timeAgo(new Date(2025, 11, 31, 9).toISOString(), now)).toBe("Dec 31, 2025");
  });
  it("calls a time slightly in the future now (clock drift)", () => {
    expect(timeAgo(ago(-5_000), now)).toBe("now");
  });
});

describe("likeCountLabel", () => {
  it("says like or likes", () => {
    expect(likeCountLabel(0)).toBe("0 likes");
    expect(likeCountLabel(1)).toBe("1 like");
    expect(likeCountLabel(1204)).toBe("1,204 likes");
  });
});
