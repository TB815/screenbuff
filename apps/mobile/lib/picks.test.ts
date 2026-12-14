import type { RecPick } from "@screenbuff/db";
import { describe, expect, it } from "vitest";
import { noneRemoved, visiblePicks, withId, withoutId } from "./picks";

const pick = (id: number) => ({ title: { id } }) as unknown as RecPick;

describe("picks state helpers", () => {
  it("adds and removes ids without changing the old set", () => {
    const a = new Set<number>();
    const b = withId(a, 3);
    expect(a.size).toBe(0);
    expect([...b]).toEqual([3]);
    const c = withoutId(b, 3);
    expect([...b]).toEqual([3]);
    expect(c.size).toBe(0);
  });

  it("shows a restored title again once the hidden set is reset", () => {
    const picks = [pick(1), pick(2)];
    const removed = withId(noneRemoved(), 2);
    expect(visiblePicks(picks, removed)).toHaveLength(1);
    expect(visiblePicks(picks, noneRemoved())).toHaveLength(2);
  });

  it("hides removed cards and brings one back when its id is removed from the set", () => {
    const picks = [pick(1), pick(2), pick(3)];
    const removed = withId(new Set<number>(), 2);
    expect(visiblePicks(picks, removed).map((p) => p.title.id)).toEqual([1, 3]);
    expect(visiblePicks(picks, withoutId(removed, 2))).toHaveLength(3);
  });
});
