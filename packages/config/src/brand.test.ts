import { expect, test } from "vitest";
import { APP_NAME, APP_TAGLINE, SUPPORT_EMAIL } from "./brand";

test("brand constants are defined", () => {
  expect(APP_NAME).toBe("Screenbuff");
  expect(APP_TAGLINE).toBe("Log every movie and show. See what everyone thought.");
  expect(SUPPORT_EMAIL).toBe("support@screenbuff.app");
});
