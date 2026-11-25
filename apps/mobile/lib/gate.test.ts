import { describe, expect, it } from "vitest";
import { appRouteFor } from "./gate";

const signedOut = { signedIn: false, hasUsername: false, hasOnboarded: false };
const ready = { signedIn: true, hasUsername: true, hasOnboarded: true };

describe("appRouteFor", () => {
  it("sends signed-out people from the Profile tab to sign-in", () => {
    expect(appRouteFor(signedOut, "/profile")).toBe("/sign-in");
    expect(appRouteFor(signedOut, "/profile/anything")).toBe("/sign-in");
  });

  it("lets anyone look at search, titles and people", () => {
    expect(appRouteFor(signedOut, "/search")).toBeNull();
    expect(appRouteFor(signedOut, "/movie/900000001-the-long-intermission")).toBeNull();
    expect(appRouteFor(signedOut, "/tv/900000002-harbor-lights")).toBeNull();
    expect(appRouteFor(signedOut, "/person/900000010-dana-okafor")).toBeNull();
    expect(appRouteFor(signedOut, "/profiles")).toBeNull();
  });

  it("keeps the shared rules for everything else", () => {
    expect(appRouteFor(signedOut, "/home")).toBe("/sign-in");
    expect(appRouteFor(ready, "/")).toBe("/home");
    expect(appRouteFor(ready, "/profile")).toBeNull();
    expect(appRouteFor({ ...ready, hasUsername: false }, "/profile")).toBe("/welcome/username");
  });
});
