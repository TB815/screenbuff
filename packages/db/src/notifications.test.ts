import { describe, expect, it } from "vitest";
import {
  NOTIFICATION_KINDS,
  notificationHref,
  notificationText,
  type NotificationItem,
  type NotificationKind,
} from "./notifications";

function item(kind: NotificationKind, extra: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: 1,
    kind,
    actor: { id: "u1", username: "bob", display_name: "Bob", avatar_url: null },
    logId: null,
    listId: null,
    commentId: null,
    titleName: null,
    listName: null,
    createdAt: "2026-11-26T00:00:00Z",
    readAt: null,
    href: "",
    ...extra,
  };
}

describe("notificationText", () => {
  it("uses the exact copy for every kind", () => {
    expect(notificationText(item("follow"))).toBe("@bob followed you");
    expect(notificationText(item("follow_request"))).toBe("@bob asked to follow you");
    expect(notificationText(item("follow_accepted"))).toBe("@bob accepted your follow request");
    expect(notificationText(item("review_like", { logId: 5, titleName: "Harbor Lights" }))).toBe(
      "@bob liked your review of Harbor Lights",
    );
    expect(notificationText(item("list_like", { listId: 7, listName: "Cozy" }))).toBe(
      "@bob liked your list Cozy",
    );
    expect(notificationText(item("comment", { logId: 5, titleName: "Harbor Lights" }))).toBe(
      "@bob commented on your review of Harbor Lights",
    );
    expect(notificationText(item("comment", { listId: 7, listName: "Cozy" }))).toBe(
      "@bob commented on your list Cozy",
    );
    expect(notificationText(item("mention", { listId: 7 }))).toBe("@bob mentioned you");
    expect(notificationText(item("list_invite", { listId: 7, listName: "Cozy" }))).toBe(
      "@bob invited you to edit Cozy",
    );
  });

  it("covers every kind", () => {
    for (const kind of NOTIFICATION_KINDS) expect(notificationText(item(kind))).toContain("@bob");
  });
});

describe("notificationHref", () => {
  it("sends people notifications to the profile", () => {
    expect(notificationHref(item("follow"))).toBe("/u/bob");
    expect(notificationHref(item("follow_accepted"))).toBe("/u/bob");
  });

  it("sends follow requests to the requests page", () => {
    expect(notificationHref(item("follow_request"))).toBe("/settings/requests");
  });

  it("sends review notifications to the review", () => {
    expect(notificationHref(item("review_like", { logId: 5 }))).toBe("/review/5");
  });

  it("sends list notifications to the list", () => {
    expect(notificationHref(item("list_like", { listId: 7 }))).toBe("/list/7");
    expect(notificationHref(item("list_invite", { listId: 7 }))).toBe("/list/7");
  });

  it("sends comments and mentions to whichever of review or list is set", () => {
    expect(notificationHref(item("comment", { logId: 5 }))).toBe("/review/5");
    expect(notificationHref(item("comment", { listId: 7 }))).toBe("/list/7");
    expect(notificationHref(item("mention", { logId: 5 }))).toBe("/review/5");
    expect(notificationHref(item("mention", { listId: 7 }))).toBe("/list/7");
  });
});
