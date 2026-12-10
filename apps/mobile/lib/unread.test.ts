import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ markNotificationsRead: vi.fn(), unreadNotificationCount: vi.fn() }));
vi.mock("@screenbuff/db", () => db);
vi.mock("./supabase", () => ({ supabase: () => "client" }));

import { countUnread, markReadUpTo } from "./unread";

beforeEach(() => {
  vi.resetAllMocks();
  db.unreadNotificationCount.mockResolvedValue(0);
});

describe("unread notifications", () => {
  it("marks up to exactly the time the database gave", async () => {
    db.markNotificationsRead.mockResolvedValue(undefined);
    await markReadUpTo("2026-12-07T10:00:00.123456+00:00");
    expect(db.markNotificationsRead).toHaveBeenCalledWith(
      "client",
      "2026-12-07T10:00:00.123456+00:00",
    );
  });

  it("counts only after marking has finished, so going back quickly shows no old badge", async () => {
    let finish = () => {};
    db.markNotificationsRead.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    void markReadUpTo("2026-12-07T10:00:00Z");
    const count = countUnread();
    await Promise.resolve();
    expect(db.unreadNotificationCount).not.toHaveBeenCalled();
    finish();
    expect(await count).toBe(0);
  });

  it("still counts when marking failed", async () => {
    db.markNotificationsRead.mockRejectedValue(new Error("offline"));
    db.unreadNotificationCount.mockResolvedValue(2);
    await markReadUpTo("2026-12-07T10:00:00Z");
    expect(await countUnread()).toBe(2);
  });

  it("has no count when counting fails", async () => {
    db.unreadNotificationCount.mockRejectedValue(new Error("offline"));
    expect(await countUnread()).toBeNull();
  });
});
