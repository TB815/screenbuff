import { expect, test } from "vitest";
import { SUPPORTER_PLANS } from "./index";

test("ships with no plan on offer", () => {
  expect(SUPPORTER_PLANS).toEqual({ monthly: { label: null }, yearly: { label: null } });
});
