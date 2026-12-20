import { expect, it, vi } from "vitest";

// The website and the phone app import index.ts. If anything it loads ever reaches Anthropic's library,
// this makes the import fail.
vi.mock("@anthropic-ai/sdk", () => {
  throw new Error("index.ts must not load @anthropic-ai/sdk");
});

it("keeps Anthropic's library and the checks out of what the apps import", async () => {
  const index = await import("./index.ts");
  expect(index).toHaveProperty("imageUrl");
  expect(Object.keys(index).filter((name) => /judge|moderat|checks/i.test(name))).toEqual([]);
  await expect(import("./checks.ts")).rejects.toThrow(); // the guard itself works
});
