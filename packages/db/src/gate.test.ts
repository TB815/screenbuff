import { describe, expect, it } from "vitest";
import { routeFor } from "./gate";

const signedOut = {
  signedIn: false,
  hasUsername: false,
  hasOnboarded: false,
  needsAgreement: false,
};
const noUsername = {
  signedIn: true,
  hasUsername: false,
  hasOnboarded: false,
  needsAgreement: false,
};
const unonboarded = {
  signedIn: true,
  hasUsername: true,
  hasOnboarded: false,
  needsAgreement: false,
};
const ready = { signedIn: true, hasUsername: true, hasOnboarded: true, needsAgreement: false };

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

describe("routeFor, for people who still have to agree", () => {
  const states = [noUsername, unonboarded, ready].map((s) => ({ ...s, needsAgreement: true }));
  it("sends them to the join step from anywhere", () => {
    for (const state of states) {
      for (const path of [
        "/",
        "/home",
        "/sign-in",
        "/welcome/username",
        "/movie/1-x",
        "/lists/new",
      ]) {
        expect(routeFor(state, path)).toBe("/welcome/start");
      }
      expect(routeFor(state, "/welcome/start")).toBeNull();
    }
  });
  it("lets them read what they are asked to agree to", () => {
    for (const state of states) {
      for (const path of [
        "/legal/terms",
        "/legal/privacy",
        "/guidelines",
        "/join-closed",
        "/auth/callback",
      ]) {
        expect(routeFor(state, path)).toBeNull();
      }
    }
  });
  it("lets existing accounts take their data and leave", () => {
    const [fresh, , existing] = states;
    for (const path of ["/settings/account", "/settings/export"]) {
      expect(routeFor(existing!, path)).toBeNull();
      expect(routeFor(fresh!, path)).toBe("/welcome/start");
    }
    expect(routeFor(existing!, "/settings/profile")).toBe("/welcome/start");
  });
  it("has nothing for people who don't have to", () => {
    expect(routeFor(noUsername, "/welcome/start")).toBe("/welcome/username");
    expect(routeFor(unonboarded, "/welcome/start")).toBe("/welcome/favorites");
    expect(routeFor(ready, "/welcome/start")).toBe("/home");
    expect(routeFor(signedOut, "/welcome/start")).toBe("/sign-in");
  });
});

it("keeps the legal pages open to everyone, also halfway through signing up", () => {
  for (const state of [signedOut, noUsername, unonboarded, ready]) {
    for (const path of ["/legal/privacy", "/guidelines", "/join-closed"]) {
      expect(routeFor(state, path)).toBeNull();
    }
  }
});
