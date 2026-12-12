import { describe, expect, it } from "vitest";
import { rankedRows, rowDetail } from "./best-episodes";

const row = { season_number: 1, episode_number: 2, name: "Fog", share: 75 };

describe("rankedRows and rowDetail", () => {
  it("shows the fan count when the database gives it", () => {
    const [ranked] = rankedRows([{ ...row, fans: 3 }]);
    expect(ranked).toEqual({ code: "S1 E2", name: "Fog", share: 75, fans: 3 });
    expect(rowDetail(ranked!, 4)).toBe("3 of 4 fans · 75% of Top 5s");
  });

  it("shows the share alone when the fan count is missing (older database)", () => {
    const [ranked] = rankedRows([row]);
    expect(ranked?.fans).toBeNull();
    expect(rowDetail(ranked!, 4)).toBe("75% of Top 5s");
    expect(rowDetail(ranked!, 4)).not.toMatch(/undefined|NaN/);
  });

  it("reads a share the database sends as text", () => {
    expect(rankedRows([{ ...row, share: "50", fans: 2 }])[0]?.share).toBe(50);
  });
});
