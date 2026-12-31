import { test } from "@playwright/test";
import { setChecks, setJoin } from "./checks-db";

// Before every other spec: they expect the automatic checks and the join step to be off.
test("switch the automatic checks and the join step off", () => {
  setChecks(false);
  setJoin(false);
});
