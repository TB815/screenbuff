import { test } from "@playwright/test";
import { setChecks } from "./checks-db";

// Runs after checks.spec.ts whatever happened there, so the switch is never left on.
test("switch the automatic checks off again", () => setChecks(false));
