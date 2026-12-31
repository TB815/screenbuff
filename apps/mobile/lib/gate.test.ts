import { describe, expect, it } from "vitest";
import { appRouteFor } from "./gate";

const signedOut = {
  signedIn: false,
  hasUsername: false,
  hasOnboarded: false,
  needsAgreement: false,
};
const ready = { signedIn: true, hasUsername: true, hasOnboarded: true, needsAgreement: false };

describe("appRouteFor", () => {
  it("sends signed-out people from the Profile tab to sign-in", () => {
    expect(appRouteFor(signedOut, "/profile")).toBe("/sign-in");
    expect(appRouteFor(signedOut, "/profile/anything")).toBe("/sign-in");
  });

  it("sends signed-out people from the Top 5 editor to sign-in", () => {
    expect(appRouteFor(signedOut, "/top5/900000002-harbor-lights")).toBe("/sign-in");
    expect(appRouteFor(ready, "/top5/900000002-harbor-lights")).toBeNull();
  });

  it("sends signed-out people from notifications and list creation to sign-in", () => {
    expect(appRouteFor(signedOut, "/notifications")).toBe("/sign-in");
    expect(appRouteFor(signedOut, "/lists/new")).toBe("/sign-in");
    expect(appRouteFor(signedOut, "/list/5-x")).toBeNull();
  });

  it("keeps settings for signed-in people, and follower lists open to anyone", () => {
    expect(appRouteFor(signedOut, "/settings/requests")).toBe("/sign-in");
    expect(appRouteFor(signedOut, "/settings/notifications")).toBe("/sign-in");
    expect(appRouteFor(ready, "/settings/requests")).toBeNull();
    expect(appRouteFor(signedOut, "/u/alice/followers")).toBeNull();
  });

  it("sends people who haven't finished setup there, but lets them through setup", () => {
    const setup = { ...ready, hasOnboarded: false };
    expect(appRouteFor(setup, "/home")).toBe("/welcome/favorites");
    expect(appRouteFor(setup, "/profile")).toBe("/welcome/favorites");
    expect(appRouteFor(setup, "/welcome/favorites")).toBeNull();
    expect(appRouteFor(setup, "/welcome/services")).toBeNull();
    expect(appRouteFor(ready, "/welcome/favorites")).toBeNull();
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
