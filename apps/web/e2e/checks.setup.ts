import { test } from "@playwright/test";
import { setChecks } from "./checks-db";

// Before every other spec: they expect the automatic checks to be off.
test("switch the automatic checks off", () => setChecks(false));
