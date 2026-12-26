import { expect, it } from "vitest";
import { orNull } from "./or-null";

it("gives the answer, or null when the work throws", async () => {
  expect(await orNull(() => Promise.resolve(5))).toBe(5);
  expect(await orNull(() => Promise.reject(new Error("later")))).toBeNull();
  const atOnce = (): Promise<number> => {
    throw new Error("at once");
  };
  expect(await orNull(atOnce)).toBeNull();
});
