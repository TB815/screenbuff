import { expect, it, vi } from "vitest";
import { orNull } from "./or-null";

it("gives the answer, or null when the work throws", async () => {
  const report = vi.fn();
  expect(await orNull(() => Promise.resolve(5), report)).toBe(5);
  expect(report).not.toHaveBeenCalled();
  expect(await orNull(() => Promise.reject(new Error("later")), report)).toBeNull();
  const atOnce = (): Promise<number> => {
    throw new Error("at once");
  };
  expect(await orNull(atOnce, report)).toBeNull();
});

it("reports what was thrown, once, and nothing else with it", async () => {
  const report = vi.fn();
  const surprise = new Error("surprise");
  await orNull(() => Promise.reject(surprise), report);
  expect(report.mock.calls).toEqual([[surprise]]);
});
