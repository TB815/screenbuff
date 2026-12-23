import { describe, expect, it } from "vitest";
import type { SeasonWithEpisodes, TitleReview } from "./catalog";
import {
  logBeingEdited,
  logFromForm,
  logSheetStartsWithChoice,
  myMarkedReviews,
  myTitleLogs,
  previousLogSummary,
  removedTop5Notes,
  rewatchDefault,
  seasonLogFor,
  seasonName,
  seasonWatchToggle,
  showsTop5Coach,
  TOP5_PROBLEM_COPY,
  top5EditorDraft,
  top5EditorPicks,
  top5Payload,
  watchedOnProblem,
  withLike,
  withMyReviews,
  type LogFormState,
} from "./log-form";
import type { Log } from "./logs";
import type { Top5Row } from "./top5";

function log(over: Partial<Log>): Log {
  return {
    id: 1,
    user_id: "u",
    title_id: 10,
    season_id: null,
    kind: "movie",
    watched_on: "2026-11-02",
    rating: 4.5,
    review: null,
    contains_spoilers: false,
    is_rewatch: false,
    liked: false,
    watched_through_season: null,
    source: "app",
    created_at: "2026-11-02T00:00:00Z",
    updated_at: "2026-11-02T00:00:00Z",
    ...over,
  } as Log;
}

describe("removedTop5Notes", () => {
  const removed = { state: "removed", text: "Bad", needsSupport: false } as const;
  const draft = [
    { id: 1, title: "Pilot", note: "Bad", held: removed },
    { id: 2, title: "Finale", note: "Fine", held: null },
  ];
  it("names each removed note that is still as it was", () => {
    const notes = removedTop5Notes(draft, draft);
    expect(notes.lines).toHaveLength(1);
    expect(notes.lines[0]).toMatch(/^Your note on Pilot: This was removed/);
    expect(notes.hidden).toBe(true);
  });
  it("says nothing once the note is changed or its episode is gone", () => {
    expect(removedTop5Notes(draft, [{ id: 1, note: "Better" }]).lines).toEqual([]);
    expect(removedTop5Notes(draft, [{ id: 2, note: "Fine" }]).lines).toEqual([]);
  });
});

describe("myTitleLogs", () => {
  it("takes the newest whole-title log, skipping season reviews", () => {
    const logs = [
      log({ id: 3, kind: "season", rating: 2 }),
      log({ id: 2, kind: "show", rating: 4 }),
    ];
    const mine = myTitleLogs(logs, true);
    expect(mine.latest?.id).toBe(2);
    expect(mine.myRating).toBe(4);
    expect(mine.showLog?.id).toBe(2);
  });
  it("has no show log for a movie, and nothing when you haven't logged it", () => {
    expect(myTitleLogs([log({ id: 5 })], false).showLog).toBeNull();
    expect(myTitleLogs([], true)).toEqual({ latest: null, myRating: null, showLog: null });
  });
});

describe("seasonLogFor", () => {
  it("finds your review of that season only", () => {
    const logs = [log({ id: 1, kind: "season", season_id: 7 }), log({ id: 2, kind: "show" })];
    expect(seasonLogFor(logs, 7)?.id).toBe(1);
    expect(seasonLogFor(logs, 8)).toBeNull();
  });
});

describe("the log sheet's start", () => {
  const previous = log({ id: 9 });
  it("asks edit-or-again only for a movie you've logged before", () => {
    expect(logSheetStartsWithChoice("movie", null, previous)).toBe(true);
    expect(logSheetStartsWithChoice("movie", null, null)).toBe(false);
    expect(logSheetStartsWithChoice("show", null, previous)).toBe(false);
    expect(logSheetStartsWithChoice("movie", previous, previous)).toBe(false);
  });
  it("edits the last log, or starts a new one for 'Log again'", () => {
    expect(logBeingEdited("movie", "edit", null, previous)?.id).toBe(9);
    expect(logBeingEdited("movie", "again", null, previous)).toBeNull();
    expect(logBeingEdited("movie", null, null, previous)).toBeNull();
  });
  it("always edits your one show or season review", () => {
    const mine = log({ id: 4, kind: "show" });
    expect(logBeingEdited("show", "edit", mine, null)?.id).toBe(4);
    expect(logBeingEdited("season", "edit", null, null)).toBeNull();
  });
  it("turns 'I've seen this before' on for a movie logged before", () => {
    expect(rewatchDefault("movie", previous)).toBe(true);
    expect(rewatchDefault("movie", null)).toBe(false);
    expect(rewatchDefault("show", previous)).toBe(false);
  });
  it("sums up the last log", () => {
    expect(previousLogSummary({ watched_on: "2026-11-02", rating: 4.5 })).toMatch(
      /^You logged this on .+ and rated it 4\.5\.$/,
    );
    expect(previousLogSummary({ watched_on: "2026-11-02", rating: null })).not.toContain("rated");
  });
});

describe("watchedOnProblem", () => {
  const today = "2026-11-25";
  it("accepts today and earlier days", () => {
    expect(watchedOnProblem("2026-11-25", today)).toBeNull();
    expect(watchedOnProblem("1999-01-31", today)).toBeNull();
  });
  it("rejects later days", () => {
    expect(watchedOnProblem("2026-11-26", today)).toBe("future");
  });
  it("rejects things that aren't days", () => {
    expect(watchedOnProblem("", today)).toBe("invalid");
    expect(watchedOnProblem("2026-2-3", today)).toBe("invalid");
    expect(watchedOnProblem("2026-02-30", today)).toBe("invalid");
    expect(watchedOnProblem("yesterday", today)).toBe("invalid");
  });
});

describe("logFromForm", () => {
  const form: LogFormState = {
    titleId: 10,
    mediaType: "tv",
    kind: "show",
    watchedOn: "2026-11-25",
    rating: 4,
    review: "  ",
    spoilers: true,
    rewatch: false,
    liked: true,
    through: 2,
  };
  it("treats a blank review as none, so spoilers don't count", () => {
    const { input, event } = logFromForm(form, true);
    expect(input.review).toBeNull();
    expect(input.containsSpoilers).toBe(false);
    expect(input.watchedThroughSeason).toBe(2);
    expect(event).toEqual({
      media_type: "tv",
      rated: true,
      reviewed: false,
      rewatch: false,
      spoiler: false,
    });
  });
  it("keeps the review and spoiler flag when there's text", () => {
    const { input, event } = logFromForm({ ...form, review: "Great finale" }, true);
    expect(input.review).toBe("Great finale");
    expect(input.containsSpoilers).toBe(true);
    expect(event?.reviewed).toBe(true);
    expect(event?.spoiler).toBe(true);
  });
  it("only shows keep 'Watched through season'", () => {
    const { input } = logFromForm({ ...form, kind: "season", seasonId: 3 }, true);
    expect(input.watchedThroughSeason).toBeNull();
    expect(input.seasonId).toBe(3);
  });
  it("counts a log once: no title_logged event when editing a saved log", () => {
    const { input, event } = logFromForm({ ...form, review: "Changed my mind" }, false);
    expect(event).toBeNull();
    expect(input.review).toBe("Changed my mind");
  });
  it("never puts the title or review text in the event", () => {
    const { event } = logFromForm({ ...form, review: "secret words" }, true);
    expect(JSON.stringify(event)).not.toContain("secret");
  });
});

describe("showsTop5Coach", () => {
  it("shows after your first show rating with no picks yet", () => {
    expect(showsTop5Coach({ kind: "show" }, true, 0, false)).toBe(true);
  });
  it("doesn't show on edits, movies, existing picks, or once seen", () => {
    expect(showsTop5Coach({ kind: "show" }, false, 0, false)).toBe(false);
    expect(showsTop5Coach({ kind: "movie" }, true, 0, false)).toBe(false);
    expect(showsTop5Coach({ kind: "season" }, true, 0, false)).toBe(false);
    expect(showsTop5Coach({ kind: "show" }, true, 2, false)).toBe(false);
    expect(showsTop5Coach({ kind: "show" }, true, 0, true)).toBe(false);
  });
});

describe("Top 5 helpers", () => {
  const seasons = [
    {
      id: 1,
      season_number: 2,
      name: null,
      episodes: [
        { id: 23, season_number: 2, episode_number: 3, name: null },
        { id: 25, season_number: 2, episode_number: 5, name: "The Storm" },
      ],
    },
  ] as unknown as SeasonWithEpisodes[];
  const rows = [
    { episode_id: 25, note: "best", rank: 1 },
    { episode_id: 99, note: null, rank: 2 },
    { episode_id: 23, note: null, rank: 3 },
  ] as unknown as Top5Row[];
  const code = (s: number, e: number) => `S${s} E${e}`;

  it("turns saved rows into editor picks in rank order, skipping unlisted episodes", () => {
    expect(top5EditorPicks(seasons, rows, code)).toEqual([
      { id: 25, title: "The Storm", code: "S2 E5", note: "best" },
      { id: 23, title: "Episode 3", code: "S2 E3", note: null },
    ]);
  });
  it("names unnamed seasons", () => {
    expect(seasonName({ name: null, season_number: 2 })).toBe("Season 2");
    expect(seasonName({ name: "Specials", season_number: 0 })).toBe("Specials");
  });
  it("drops blank notes from the payload", () => {
    expect(
      top5Payload([
        { id: 1, note: "  " },
        { id: 2, note: " ok " },
        { id: 3, note: null },
      ]),
    ).toEqual([
      { episodeId: 1, note: null },
      { episodeId: 2, note: "ok" },
      { episodeId: 3, note: null },
    ]);
  });
  it("has words for every reason a Top 5 can't be saved", () => {
    for (const reason of [
      "too_many",
      "duplicate",
      "note_too_long",
      "needs_review",
      "wrong_show",
    ] as const) {
      expect(TOP5_PROBLEM_COPY[reason]).toMatch(/\.$/);
    }
  });
});

describe("seasonWatchToggle", () => {
  it("checks off only the unchecked episodes", () => {
    expect(seasonWatchToggle([1, 2, 3], new Set([2]))).toEqual({
      allWatched: false,
      ids: [1, 3],
      on: true,
    });
  });
  it("unchecks the whole season once it's all watched", () => {
    expect(seasonWatchToggle([1, 2], new Set([1, 2]))).toEqual({
      allWatched: true,
      ids: [1, 2],
      on: false,
    });
  });
  it("never counts an empty season as watched", () => {
    expect(seasonWatchToggle([], new Set()).allWatched).toBe(false);
  });
});

describe("withLike", () => {
  const reviews = [
    { log_id: 1, liked_by_me: false, like_count: 2 },
    { log_id: 2, liked_by_me: true, like_count: 1 },
  ];
  it("likes and unlikes one review", () => {
    expect(withLike(reviews, 1, true)[0]).toEqual({ log_id: 1, liked_by_me: true, like_count: 3 });
    expect(withLike(reviews, 2, false)[1]).toEqual({
      log_id: 2,
      liked_by_me: false,
      like_count: 0,
    });
  });
  it("leaves the count alone when nothing changes", () => {
    expect(withLike(reviews, 2, true)).toEqual(reviews);
  });
});

describe("held words in forms", () => {
  const form = {
    titleId: 1,
    mediaType: "movie",
    kind: "movie" as const,
    watchedOn: "2026-12-01",
    rating: 4,
    review: "My words",
    spoilers: false,
    rewatch: false,
    liked: false,
    through: null,
  };
  const removed = { state: "removed" as const, text: "My words", needsSupport: false };

  it("leaves the review out of an edit that didn't change it, so a waiting one keeps its place", () => {
    expect(logFromForm(form, false, "My words").input.review).toBeUndefined();
    expect(logFromForm({ ...form, review: "New" }, false, "My words").input.review).toBe("New");
  });
  it("still clears a review on purpose, and always sends a new log's", () => {
    expect(logFromForm({ ...form, review: " " }, false, "My words").input.review).toBeNull();
    expect(logFromForm(form, true, "My words").input.review).toBe("My words");
    expect(logFromForm(form, false).input.review).toBe("My words");
  });
  it("opens the Top 5 editor with a removed note, which the page itself doesn't show", () => {
    const pick = { id: 1, title: "Pilot", code: "S1 E1", note: null, held: removed };
    expect(top5EditorDraft([pick])[0]?.note).toBe("My words");
    expect(top5EditorDraft([{ ...pick, held: null }])[0]?.note).toBeNull();
  });
});

describe("your own reviews on a title page", () => {
  const me = { id: "me", username: "ann", display_name: null, avatar_url: null, supporter: false };
  const log = (over: object) =>
    ({
      id: 5,
      user_id: "me",
      kind: "movie",
      rating: 4,
      review: "My words",
      contains_spoilers: false,
      is_rewatch: false,
      watched_on: "2026-12-01",
      source: "app",
      held: { state: "checking", text: "My words", needsSupport: false },
      ...over,
    }) as unknown as Log;

  it("gives the title page your waiting reviews, with no likes yet", () => {
    expect(withMyReviews([], myMarkedReviews([log({})], me))).toEqual([
      expect.objectContaining({ log_id: 5, username: "ann", review: "My words", like_count: 0 }),
    ]);
  });
  it("leaves out public, removed, season and empty ones", () => {
    const logs = [
      log({ held: null }),
      log({ review: null, held: { state: "removed", text: "x", needsSupport: false } }),
      log({ kind: "season" }),
      log({ review: null, held: null }),
    ];
    expect(withMyReviews([], myMarkedReviews(logs, me))).toEqual([]);
  });

  const listed = (id: number) => ({ log_id: id, review: "Public", like_count: 3 }) as TitleReview;
  it("puts waiting ones first, once, and lets the public list win when one was approved", () => {
    const mine = myMarkedReviews([log({})], me);
    expect(withMyReviews([listed(9)], mine).map((r) => [r.log_id, r.held?.state])).toEqual([
      [5, "checking"],
      [9, undefined],
    ]);
    const approved = withMyReviews([listed(5)], mine);
    expect(approved).toEqual([{ ...listed(5), held: null }]);
  });
  it("marks a public one whose author may be at risk, only where it is listed", () => {
    const held = { state: "public" as const, text: null, needsSupport: true };
    const mine = myMarkedReviews([log({ held })], me);
    expect(withMyReviews([listed(9), listed(5)], mine)).toEqual([
      { ...listed(9), held: null },
      { ...listed(5), held },
    ]);
    // On a page of the list that isn't loaded yet.
    expect(withMyReviews([listed(9)], mine)).toHaveLength(1);
  });
  it("marks one that we blurred, only where it is listed, and not when you marked it yourself", () => {
    const blurred = myMarkedReviews([log({ held: null, spoiler_auto: true })], me);
    expect(withMyReviews([listed(9), listed(5)], blurred).map((r) => r.auto_blurred)).toEqual([
      undefined,
      true,
    ]);
    expect(withMyReviews([listed(9)], blurred)).toHaveLength(1);
    const own = log({ held: null, spoiler_auto: true, contains_spoilers: true });
    expect(myMarkedReviews([own], me)).toEqual([]);
  });
});
