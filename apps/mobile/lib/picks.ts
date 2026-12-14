import type { HiddenPick, RecPick } from "@screenbuff/db";

export const PICK_FAILED = "Something went wrong. Try again.";

export const HIDDEN_EMPTY =
  "Nothing hidden. Titles you mark Not interested or Already seen show up here.";

export const MARK_LABELS: Record<HiddenPick["mark"], string> = {
  not_interested: "Not interested",
  already_seen: "Already seen",
};

/** Nothing hidden on this screen yet (what a screen starts from each time it comes into view). */
export function noneRemoved(): ReadonlySet<number> {
  return new Set();
}

/** The set with `id` added (a new set; the old one is left alone). */
export function withId(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  return new Set(set).add(id);
}

/** The set without `id` (a new set; the old one is left alone). */
export function withoutId(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const next = new Set(set);
  next.delete(id);
  return next;
}

/** The picks to show: what the server sent, minus cards hidden on this screen. */
export function visiblePicks(picks: RecPick[], removed: ReadonlySet<number>): RecPick[] {
  return picks.filter((p) => !removed.has(p.title.id));
}
