import { test } from "@playwright/test";
import { setChecks, setJoin } from "./checks-db";

// Runs after checks.spec.ts and join.spec.ts whatever happened there, so neither switch is left on.
test("switch the automatic checks and the join step off again", () => {
  setChecks(false);
  setJoin(false);
});
