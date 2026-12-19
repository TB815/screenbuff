import { describe, expect, it } from "vitest";
import { salesOpen, supporterPage } from "./supporter";

const visitor = {
  salesOpen: false,
  signedIn: false,
  supporter: false,
  checkout: null,
  hasOne: false,
};
const member = { ...visitor, signedIn: true };

describe("salesOpen", () => {
  it("is off when nothing is set (and never throws, so the build without settings works)", () => {
    expect(salesOpen()).toBe(false);
  });
});

describe("supporterPage", () => {
  it("says memberships open soon while sales are off", () => {
    expect(supporterPage(visitor)).toEqual({ message: null, note: null, action: "soon" });
    expect(supporterPage(member).action).toBe("soon");
  });
  it("offers a membership when sales are on, signed in or not", () => {
    expect(supporterPage({ ...visitor, salesOpen: true }).action).toBe("buy");
    expect(supporterPage({ ...member, salesOpen: true }).action).toBe("buy");
  });
  it("lets a supporter manage theirs whether or not sales are on", () => {
    for (const open of [true, false])
      expect(supporterPage({ ...member, supporter: true, salesOpen: open }).action).toBe("manage");
  });
  it("switches to managing when billing says they already have one", () => {
    expect(supporterPage({ ...member, salesOpen: true, hasOne: true }).action).toBe("manage");
  });
  it("says no charge was made after cancelling, and still offers the membership", () => {
    expect(supporterPage({ ...member, salesOpen: true, checkout: "cancelled" })).toEqual({
      message: "No charge was made.",
      note: null,
      action: "buy",
    });
  });
  it("says thanks after paying, and only says the badge is there when it is", () => {
    const waiting = supporterPage({ ...member, salesOpen: true, checkout: "done" });
    expect(waiting.message).toBe("Thanks for supporting Screenbuff!");
    expect(waiting.note).toMatch(/shows up once/);
    // No second purchase while the first is being confirmed.
    expect(waiting.action).toBe("manage");
    const active = supporterPage({ ...member, supporter: true, checkout: "done" });
    expect(active.message).toBe("Thanks for supporting Screenbuff!");
    expect(active.note).toBeNull();
    expect(active.action).toBe("manage");
  });
  it("doesn't offer a signed-out visitor someone's membership to manage", () => {
    expect(supporterPage({ ...visitor, checkout: "done" }).action).toBe("soon");
  });
});
