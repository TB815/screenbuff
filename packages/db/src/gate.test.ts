import { describe, expect, it } from "vitest";
import { routeFor } from "./gate";

const signedOut = { signedIn: false, hasUsername: false };
const noUsername = { signedIn: true, hasUsername: false };
const ready = { signedIn: true, hasUsername: true };

describe("routeFor", () => {
  it("sends signed-out users on protected paths to /sign-in", () => {
    expect(routeFor(signedOut, "/home")).toBe("/sign-in");
    expect(routeFor(signedOut, "/welcome/username")).toBe("/sign-in");
    expect(routeFor(signedOut, "/settings/account")).toBe("/sign-in");
  });

  it("lets signed-out users see public paths", () => {
    expect(routeFor(signedOut, "/")).toBeNull();
    expect(routeFor(signedOut, "/sign-in")).toBeNull();
    expect(routeFor(signedOut, "/auth/callback")).toBeNull();
    // Only whole path segments count: /homework is not /home.
    expect(routeFor(signedOut, "/homework")).toBeNull();
  });

  it("redirects-to-onboarding", () => {
    expect(routeFor(noUsername, "/home")).toBe("/welcome/username");
  });

  it("sends signed-in users without a username everywhere else to onboarding", () => {
    expect(routeFor(noUsername, "/")).toBe("/welcome/username");
    expect(routeFor(noUsername, "/sign-in")).toBe("/welcome/username");
    expect(routeFor(noUsername, "/settings/account")).toBe("/welcome/username");
  });

  it("leaves signed-in users without a username on onboarding and auth paths", () => {
    expect(routeFor(noUsername, "/welcome/username")).toBeNull();
    expect(routeFor(noUsername, "/auth/callback")).toBeNull();
  });

  it("sends signed-in users with a username from /sign-in and / to /home", () => {
    expect(routeFor(ready, "/sign-in")).toBe("/home");
    expect(routeFor(ready, "/")).toBe("/home");
  });

  it("otherwise returns null", () => {
    expect(routeFor(ready, "/home")).toBeNull();
    expect(routeFor(ready, "/settings/account")).toBeNull();
    expect(routeFor(ready, "/welcome/username")).toBeNull();
  });
});
