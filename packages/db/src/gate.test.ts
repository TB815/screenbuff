import { describe, expect, it } from "vitest";
import { routeFor } from "./gate";

const signedOut = { signedIn: false, hasUsername: false, hasOnboarded: false };
const noUsername = { signedIn: true, hasUsername: false, hasOnboarded: false };
const unonboarded = { signedIn: true, hasUsername: true, hasOnboarded: false };
const ready = { signedIn: true, hasUsername: true, hasOnboarded: true };

describe("routeFor", () => {
  it("sends signed-out users on protected paths to /sign-in", () => {
    expect(routeFor(signedOut, "/home")).toBe("/sign-in");
    expect(routeFor(signedOut, "/welcome/username")).toBe("/sign-in");
    expect(routeFor(signedOut, "/settings/account")).toBe("/sign-in");
    expect(routeFor(signedOut, "/notifications")).toBe("/sign-in");
    expect(routeFor(signedOut, "/lists/new")).toBe("/sign-in");
    expect(routeFor(signedOut, "/for-you")).toBe("/sign-in");
  });

  it("keeps list pages (/list/...) public", () => {
    expect(routeFor(signedOut, "/list/5-x")).toBeNull();
  });

  it("keeps the ideas board and the supporter page public", () => {
    for (const path of ["/ideas", "/ideas/12", "/supporter"]) {
      expect(routeFor(signedOut, path)).toBeNull();
      expect(routeFor(ready, path)).toBeNull();
    }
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

  it("sends-unonboarded-to-setup", () => {
    expect(routeFor(unonboarded, "/home")).toBe("/welcome/favorites");
    expect(routeFor(unonboarded, "/")).toBe("/welcome/favorites");
    expect(routeFor(unonboarded, "/sign-in")).toBe("/welcome/favorites");
    expect(routeFor(unonboarded, "/settings/account")).toBe("/welcome/favorites");
    expect(routeFor(unonboarded, "/welcome/services")).toBeNull();
    expect(routeFor(unonboarded, "/welcome/favorites")).toBeNull();
    expect(routeFor(unonboarded, "/auth/callback")).toBeNull();
  });

  it("keeps public pages public for signed-out visitors", () => {
    expect(routeFor(signedOut, "/movie/1-x")).toBeNull();
    expect(routeFor(signedOut, "/tv/1-x")).toBeNull();
    expect(routeFor(signedOut, "/person/1-x")).toBeNull();
    expect(routeFor(signedOut, "/search")).toBeNull();
    expect(routeFor(signedOut, "/u/alice")).toBeNull();
  });

  it("still asks for a username before setup", () => {
    expect(routeFor(noUsername, "/welcome/favorites")).toBe("/welcome/username");
  });
});
