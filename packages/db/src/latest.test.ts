import { describe, expect, it } from "vitest";
import { latestOnly } from "./latest";

describe("latestOnly", () => {
  it("only the newest request counts", () => {
    const latest = latestOnly();
    const first = latest.start();
    const second = latest.start();
    expect(latest.isCurrent(first)).toBe(false);
    expect(latest.isCurrent(second)).toBe(true);
  });

  it("cancel makes every request in flight stale", () => {
    const latest = latestOnly();
    const a = latest.start();
    latest.cancel();
    expect(latest.isCurrent(a)).toBe(false);
  });
});
