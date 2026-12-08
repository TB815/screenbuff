import { describe, expect, it } from "vitest";
import { feedHref, type FeedItem } from "./feed";

const item = (extra: Partial<FeedItem>): FeedItem => ({
  kind: "logged",
  at: "2026-11-26T00:00:00Z",
  key: "log:1",
  actor: { id: "u1", username: "bob", display_name: "Bob", avatar_url: null },
  title: { id: 1, media_type: "tv", tmdb_id: 9, name: "Harbor Lights", poster_path: null },
  rating: null,
  review: null,
  containsSpoilers: false,
  logId: 5,
  listId: null,
  listName: null,
  listCount: null,
  ...extra,
});

describe("feedHref", () => {
  it("sends a review to its own page", () => {
    expect(feedHref(item({ kind: "reviewed" }))).toBe("/review/5");
  });
  it("sends logs and Top 5s to the title", () => {
    expect(feedHref(item({ kind: "logged" }))).toBe("/tv/9-harbor-lights");
    expect(feedHref(item({ kind: "ranked" }))).toBe("/tv/9-harbor-lights");
  });
  it("sends a new list to the list", () => {
    expect(
      feedHref(
        item({ kind: "listed", title: null, logId: null, listId: 7, listName: "Cozy ones" }),
      ),
    ).toBe("/list/7-cozy-ones");
  });
});
