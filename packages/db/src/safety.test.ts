import { describe, expect, it } from "vitest";
import { commentErrorCopy } from "./comments";
import {
  REPORT_REASONS,
  SafetyError,
  isCaptchaError,
  reportErrorCopy,
  safetyErrorCopy,
  safetyErrorFrom,
} from "./safety";

describe("isCaptchaError", () => {
  it("recognizes a refused or unfinished bot check, and nothing else", () => {
    expect(isCaptchaError({ code: "captcha_failed", message: "request disallowed" })).toBe(true);
    expect(
      isCaptchaError({
        code: "unexpected_failure",
        message: "captcha verification process failed",
      }),
    ).toBe(true);
    expect(isCaptchaError({ code: "over_email_send_rate_limit", message: "wait" })).toBe(false);
    expect(isCaptchaError({ code: "user_banned", message: "User is banned" })).toBe(false);
  });
});

describe("safety error copy", () => {
  it("says who the comment limit is about", () => {
    expect(safetyErrorCopy(new SafetyError("comments_limited"), { ownerName: "Alice" })).toBe(
      "Only people Alice follows can comment.",
    );
    expect(safetyErrorCopy(new SafetyError("comments_limited"))).toBe(
      "Only people they follow can comment.",
    );
  });

  it("has exact copy for the rest", () => {
    expect(safetyErrorCopy(new SafetyError("account_limited"))).toBe(
      "Your account is limited right now, so you can't post this.",
    );
    expect(safetyErrorCopy(new SafetyError("daily_limit_reached"))).toBe(
      "That's the limit for today. Try again tomorrow.",
    );
    expect(safetyErrorCopy(new SafetyError("links_not_allowed_yet"))).toBe(
      "Links unlock after you've been here a few days.",
    );
    expect(safetyErrorCopy(new SafetyError("report_limit_reached"))).toBe(
      "You've sent a lot of reports today. We'll get to them.",
    );
    expect(safetyErrorCopy(new SafetyError("too_many_muted_words"))).toBe(
      "You can mute up to 100 words.",
    );
  });

  it("falls back for anything else", () => {
    expect(safetyErrorCopy(new Error("boom"))).toBe("Something went wrong. Try again.");
    expect(safetyErrorCopy(new Error("boom"), { fallback: "Nope." })).toBe("Nope.");
  });

  it("turns database messages into SafetyErrors", () => {
    expect(safetyErrorFrom({ message: "comments_limited" })?.reason).toBe("comments_limited");
    expect(safetyErrorFrom({ message: "daily_limit_reached" })?.reason).toBe("daily_limit_reached");
    expect(safetyErrorFrom({ message: "cannot_report_own" })?.reason).toBe("cannot_report_own");
    expect(safetyErrorFrom({ message: "something else" })).toBeNull();
  });

  it("explains a refused comment through the comment helper", () => {
    const target = { logId: 1 };
    expect(commentErrorCopy(new SafetyError("account_limited"), target)).toBe(
      "Your account is limited right now, so you can't post this.",
    );
    expect(commentErrorCopy(new SafetyError("comments_limited"), target, "Bob")).toBe(
      "Only people Bob follows can comment.",
    );
  });

  it("explains report problems", () => {
    expect(reportErrorCopy(new SafetyError("report_limit_reached"))).toBe(
      "You've sent a lot of reports today. We'll get to them.",
    );
    expect(reportErrorCopy(new SafetyError("cannot_report_own"))).toBe(
      "You can't report your own things.",
    );
    expect(reportErrorCopy(new SafetyError("forbidden"))).toBe(
      "This isn't available to report anymore.",
    );
  });
});

describe("REPORT_REASONS", () => {
  it("lists the reasons in order with their labels", () => {
    expect(REPORT_REASONS).toEqual([
      { id: "spoiler", label: "Spoilers without a warning" },
      { id: "harassment", label: "Harassment or hate" },
      { id: "spam", label: "Spam or self-promotion" },
      { id: "sexual", label: "Sexual or graphic content" },
      { id: "self_harm", label: "Someone may be at risk" },
      { id: "illegal", label: "Something illegal" },
      { id: "other", label: "Something else" },
    ]);
  });
});

describe("safetyErrorCopy for saving a review", () => {
  it("shows the limit wording, and the save-failed text for anything else", () => {
    const fallback = "We couldn't save that just now. Try again in a moment.";
    expect(safetyErrorCopy(new SafetyError("links_not_allowed_yet"), { fallback })).toBe(
      "Links unlock after you've been here a few days.",
    );
    expect(safetyErrorCopy(new SafetyError("account_limited"), { fallback })).toBe(
      "Your account is limited right now, so you can't post this.",
    );
    expect(safetyErrorCopy(new Error("offline"), { fallback })).toBe(fallback);
  });
});

describe("suspended accounts and removed reviews", () => {
  it("recognises both database errors", () => {
    expect(safetyErrorFrom({ message: "account_suspended" })?.reason).toBe("account_suspended");
    expect(safetyErrorFrom({ message: "review_removed" })?.reason).toBe("review_removed");
  });

  it("says why the save or report didn't go through", () => {
    expect(safetyErrorCopy(new SafetyError("account_suspended"))).toBe(
      "Your account is suspended, so you can't do this right now.",
    );
    expect(safetyErrorCopy(new SafetyError("review_removed"))).toBe(
      "A moderator removed this review, so it can't be written again. You can still change your rating.",
    );
    expect(reportErrorCopy(new SafetyError("account_suspended"))).toBe(
      "Your account is suspended, so you can't do this right now.",
    );
  });
});
