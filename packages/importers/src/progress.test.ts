import { describe, expect, it } from "vitest";
import { importSummary, type ImportProgress } from "./progress.ts";

const p = (over: Partial<ImportProgress>): ImportProgress => ({
  status: "running",
  total: 10,
  applied: 0,
  skipped: 0,
  unmatched: 0,
  ...over,
});

describe("importSummary", () => {
  it("counts everything handled so far while queued or running", () => {
    expect(importSummary(p({ status: "queued" }))).toBe("Importing… 0 of 10");
    expect(importSummary(p({ applied: 3, skipped: 2, unmatched: 1 }))).toBe("Importing… 6 of 10");
  });
  it("says what was added when done, and mentions the ones that need a hand", () => {
    expect(importSummary(p({ status: "done", applied: 8, skipped: 2 }))).toBe(
      "Done! 8 added to Screenbuff.",
    );
    expect(importSummary(p({ status: "done", applied: 7, unmatched: 3 }))).toBe(
      "Done! 7 added to Screenbuff. 3 need a hand.",
    );
    expect(importSummary(p({ status: "done", applied: 1, unmatched: 1 }))).toBe(
      "Done! 1 added to Screenbuff. 1 needs a hand.",
    );
  });
  it("has copy for stopped and failed imports", () => {
    expect(importSummary(p({ status: "cancelled" }))).toBe("Import stopped.");
    expect(importSummary(p({ status: "failed" }))).toBe(
      "Something went wrong with this import. Try again in a little while.",
    );
  });
});
