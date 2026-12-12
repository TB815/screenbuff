import { describe, expect, it } from "vitest";
import { tabFrom, tabQuery } from "./profile-tabs";

describe("profile tabs", () => {
  it("turns a tab into its link query and back", () => {
    expect(tabQuery("Profile")).toBe("");
    expect(tabQuery("Lists")).toBe("?tab=lists");
    expect(tabFrom("watchlist")).toBe("Watchlist");
    expect(tabQuery("Stats")).toBe("?tab=stats");
    expect(tabFrom("stats")).toBe("Stats");
  });
  it("opens Profile for a missing or unknown tab", () => {
    expect(tabFrom(undefined)).toBe("Profile");
    expect(tabFrom("settings")).toBe("Profile");
  });
});
