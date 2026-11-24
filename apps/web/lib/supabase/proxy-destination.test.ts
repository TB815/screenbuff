import { describe, expect, it } from "vitest";
import { proxyDestination } from "./proxy-destination";

const user = { id: "00000000-0000-0000-0000-000000000001" };
const dbDown = { message: "connection refused" };

describe("proxyDestination", () => {
  it("sends signed-out people on a protected page to sign-in", () => {
    expect(proxyDestination({ user: null }, "/home")).toBe("/sign-in");
  });

  it("sends people without a username to onboarding", () => {
    expect(
      proxyDestination({ user, profile: { data: { username: null }, error: null } }, "/home"),
    ).toBe("/welcome/username");
  });

  it("sends people with a username from sign-in to home", () => {
    expect(
      proxyDestination({ user, profile: { data: { username: "tyler" }, error: null } }, "/sign-in"),
    ).toBe("/home");
  });

  it("doesn't redirect when the profile lookup fails, so a hiccup never looks like 'no username'", () => {
    expect(proxyDestination({ user, profile: { data: null, error: dbDown } }, "/home")).toBeNull();
    expect(
      proxyDestination({ user, profile: { data: null, error: dbDown } }, "/sign-in"),
    ).toBeNull();
  });
});
