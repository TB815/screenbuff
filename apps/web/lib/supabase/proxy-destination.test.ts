import { describe, expect, it } from "vitest";
import { proxyDestination } from "./proxy-destination";

const user = { id: "00000000-0000-0000-0000-000000000001" };
const dbDown = { message: "connection refused" };
const ready = { username: "tyler", onboarded_at: "2026-11-25T12:00:00Z" };
const inSetup = { username: "tyler", onboarded_at: null };

describe("proxyDestination", () => {
  it("sends signed-out people on a protected page to sign-in", () => {
    expect(proxyDestination({ user: null }, "/home")).toBe("/sign-in");
  });

  it("sends people without a username to onboarding", () => {
    expect(
      proxyDestination(
        { user, profile: { data: { username: null, onboarded_at: null }, error: null } },
        "/home",
      ),
    ).toBe("/welcome/username");
  });

  it("sends people with a username but no finished setup to the first setup step", () => {
    expect(proxyDestination({ user, profile: { data: inSetup, error: null } }, "/home")).toBe(
      "/welcome/favorites",
    );
    expect(
      proxyDestination({ user, profile: { data: inSetup, error: null } }, "/welcome/services"),
    ).toBeNull();
  });

  it("sends people who finished setup from sign-in to home, and leaves Home alone", () => {
    expect(proxyDestination({ user, profile: { data: ready, error: null } }, "/sign-in")).toBe(
      "/home",
    );
    expect(proxyDestination({ user, profile: { data: ready, error: null } }, "/home")).toBeNull();
  });

  it("doesn't redirect when the profile lookup fails, so a hiccup never looks like 'no username'", () => {
    expect(proxyDestination({ user, profile: { data: null, error: dbDown } }, "/home")).toBeNull();
    expect(
      proxyDestination({ user, profile: { data: null, error: dbDown } }, "/sign-in"),
    ).toBeNull();
  });
});
