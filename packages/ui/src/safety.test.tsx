// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ActionMenu,
  CommentList,
  ModActionBar,
  ModCaseCard,
  MutedCollapse,
  NoticeBanner,
  ProfileHeader,
  RadioRow,
  ReportSheet,
  ReviewCard,
  UIProvider,
} from "./index";

Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

const reasons = [
  { id: "spoiler", label: "Spoilers without a warning" },
  { id: "self_harm", label: "Someone may be at risk" },
  { id: "other", label: "Something else" },
];
const CRISIS =
  "If someone is in danger right now, call or text 988 (Suicide & Crisis Lifeline) or call 911.";
const sheet = (over: Partial<React.ComponentProps<typeof ReportSheet>> = {}) => (
  <ReportSheet
    what="review"
    authorName="Dana Okafor"
    reasons={reasons}
    crisisLine={CRISIS}
    onSend={() => {}}
    onMute={() => {}}
    onBlock={() => {}}
    onClose={() => {}}
    {...over}
  />
);

describe("RadioRow", () => {
  it("is a radio that reports its state and calls onChange", () => {
    const onChange = vi.fn();
    wrap(<RadioRow label="Spam" checked={false} onChange={onChange} />);
    const row = screen.getByRole("radio", { name: "Spam" });
    expect(row.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(row);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
  it("announces the second line too", () => {
    wrap(<RadioRow label="Yearly" description="Test label" checked onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "Yearly, Test label" })).toBeTruthy();
  });
});

describe("ReportSheet", () => {
  it("titles the sheet and keeps Send disabled until a reason is picked", () => {
    wrap(sheet({ what: "comment" }));
    expect(screen.getByRole("dialog", { name: "Report this comment" })).toBeTruthy();
    const send = screen.getByRole("button", { name: "Send report" });
    expect(send.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Spoilers without a warning" }));
    expect(screen.getByRole("button", { name: "Send report" }).hasAttribute("disabled")).toBe(
      false,
    );
  });
  it("shows the note only after a reason is picked", () => {
    wrap(sheet());
    expect(screen.queryByLabelText("Anything we should know? (optional)")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Something else" }));
    expect(screen.getByLabelText("Anything we should know? (optional)")).toBeTruthy();
  });
  it("sends the reason and note, then thanks them (no 988 line)", async () => {
    const onSend = vi.fn();
    wrap(sheet({ onSend }));
    fireEvent.click(screen.getByRole("radio", { name: "Something else" }));
    fireEvent.change(screen.getByLabelText("Anything we should know? (optional)"), {
      target: { value: "rude" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(screen.getByText("Thanks. We'll take a look.")).toBeTruthy());
    expect(onSend).toHaveBeenCalledWith("other", "rude");
    expect(screen.queryByText(CRISIS)).toBeNull();
  });
  it("shows the 988 line only after a self_harm report", async () => {
    wrap(sheet());
    expect(screen.queryByText(CRISIS)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Someone may be at risk" }));
    expect(screen.queryByText(CRISIS)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(screen.getByText(CRISIS)).toBeTruthy());
  });
  it("shows an error from onSend and lets them try again", async () => {
    wrap(sheet({ onSend: () => Promise.reject(new Error("You've sent a lot of reports today.")) }));
    fireEvent.click(screen.getByRole("radio", { name: "Something else" }));
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() =>
      expect(screen.getByText("You've sent a lot of reports today.")).toBeTruthy(),
    );
    expect(screen.queryByText("Thanks. We'll take a look.")).toBeNull();
  });
  it("offers Mute and Block with the first name", () => {
    const onMute = vi.fn();
    const onBlock = vi.fn();
    wrap(sheet({ onMute, onBlock }));
    fireEvent.click(screen.getByRole("button", { name: "Mute Dana" }));
    fireEvent.click(screen.getByRole("button", { name: "Block Dana" }));
    expect(onMute).toHaveBeenCalledTimes(1);
    expect(onBlock).toHaveBeenCalledTimes(1);
  });
});

describe("MutedCollapse", () => {
  it("shows the children when nothing matched", () => {
    wrap(<MutedCollapse phrase={null}>Spoiler words</MutedCollapse>);
    expect(screen.getByText("Spoiler words")).toBeTruthy();
  });
  it("hides them until Show is pressed", () => {
    wrap(<MutedCollapse phrase="rosebud">Spoiler words</MutedCollapse>);
    expect(screen.getByText("Hidden: mentions a muted word")).toBeTruthy();
    expect(screen.queryByText("Spoiler words")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByText("Spoiler words")).toBeTruthy();
  });
  it("is used by ReviewCard and CommentList", () => {
    wrap(
      <>
        <ReviewCard author="A" date="d" rating={3} text="Review text" likes={0} mutedPhrase="x" />
        <CommentList
          comments={[
            {
              id: 1,
              author: "B",
              body: "Comment text",
              time: "1h",
              canDelete: false,
              mutedPhrase: "x",
            },
          ]}
          onDelete={() => {}}
        />
      </>,
    );
    expect(screen.queryByText("Review text")).toBeNull();
    expect(screen.queryByText("Comment text")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Show" }).length).toBe(2);
  });
});

describe("ActionMenu", () => {
  it("opens a list of items and runs the one picked", () => {
    const onMute = vi.fn();
    wrap(
      <ActionMenu
        label="More actions for Dana"
        items={[
          { id: "report", label: "Report", icon: "flag", onPress: () => {} },
          { id: "mute", label: "Mute Dana", icon: "volume-x", onPress: onMute },
        ]}
      />,
    );
    expect(screen.queryByRole("button", { name: "Mute Dana" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions for Dana" }));
    fireEvent.click(screen.getByRole("button", { name: "Mute Dana" }));
    expect(onMute).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Mute Dana" })).toBeNull();
  });
});

describe("NoticeBanner", () => {
  it("shows the message and can be dismissed", () => {
    const onDismiss = vi.fn();
    wrap(<NoticeBanner message="Your review of Heat was removed." onDismiss={onDismiss} />);
    expect(screen.getByRole("status").textContent).toContain("Your review of Heat was removed.");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("CommentList moderation states", () => {
  it("dims a hidden comment and lets the owner Unhide it", () => {
    const onUnhide = vi.fn();
    wrap(
      <CommentList
        comments={[
          { id: 4, author: "Sam", body: "Meh", time: "1h", canDelete: true, hidden: true },
        ]}
        onDelete={() => {}}
        onUnhide={onUnhide}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Unhide comment by Sam" }));
    expect(onUnhide).toHaveBeenCalledWith(4);
  });
  it("says Removed by Screenbuff in place of a removed comment", () => {
    wrap(
      <CommentList
        comments={[
          { id: 5, author: "Me", body: "bad words", time: "1h", canDelete: true, removed: true },
        ]}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByText("Removed by Screenbuff")).toBeTruthy();
    expect(screen.queryByText("bad words")).toBeNull();
  });
});

describe("ProfileHeader safety states", () => {
  const base = {
    name: "Dana",
    handle: "dana",
    followState: "none" as const,
    onFollow: () => {},
    followers: 3,
    following: 4,
    onOpenFollowers: () => {},
    onOpenFollowing: () => {},
  };
  it("blocked_by_me shows who you blocked and Unblock", () => {
    const onUnblock = vi.fn();
    wrap(<ProfileHeader {...base} state="blocked_by_me" onUnblock={onUnblock} />);
    expect(screen.getByText("You blocked @dana")).toBeTruthy();
    expect(screen.queryByLabelText("Follow")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Unblock" }));
    expect(onUnblock).toHaveBeenCalledTimes(1);
  });
  it("unavailable shows only the message", () => {
    wrap(<ProfileHeader {...base} state="unavailable" stats={[{ value: "9", label: "Films" }]} />);
    expect(screen.getByText("This account isn't available.")).toBeTruthy();
    expect(screen.queryByText("Films")).toBeNull();
    expect(screen.queryByText("Followers")).toBeNull();
    expect(screen.queryAllByRole("button").length).toBe(0);
  });
});

describe("ModCaseCard", () => {
  it("shows the preview, top reason, report count, user and strikes, and opens", () => {
    const onPress = vi.fn();
    wrap(
      <ModCaseCard
        preview="You are all idiots"
        topReason="Harassment or hate"
        reportCount={3}
        username="dana"
        strikes={2}
        onPress={onPress}
      />,
    );
    expect(screen.getByText("You are all idiots")).toBeTruthy();
    expect(screen.getByText("Harassment or hate")).toBeTruthy();
    expect(screen.getByText("3 reports")).toBeTruthy();
    expect(screen.getByText("@dana")).toBeTruthy();
    expect(screen.getByText("2 strikes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("leaves the person out when the case is about no one", () => {
    wrap(
      <ModCaseCard
        preview="Heat (1995)"
        topReason="Unusual ratings"
        reportCount={0}
        source="Automatic check"
        onPress={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Unusual ratings, Automatic check: Heat (1995)" }),
    ).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
  });
  it("uses singular for one report", () => {
    wrap(
      <ModCaseCard
        preview="x"
        topReason="Spam"
        reportCount={1}
        username="a_b"
        strikes={1}
        onPress={() => {}}
      />,
    );
    expect(screen.getByText("1 report")).toBeTruthy();
    expect(screen.getByText("1 strike")).toBeTruthy();
  });
});

describe("ModActionBar", () => {
  const bar = (over = {}) => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    wrap(<ModActionBar username="dana" onAction={onAction} onDismiss={onDismiss} {...over} />);
    return { onAction, onDismiss };
  };
  it("marks the suggested strike and emits strikes alone by default", () => {
    const { onAction, onDismiss } = bar({ suggested: "limit" });
    expect(screen.getByText("Suggested")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Warn" }));
    fireEvent.click(screen.getByRole("button", { name: "Limit 7 days, suggested" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onAction.mock.calls.map((c) => c[0])).toEqual([
      { remove: false, strike: "warn" },
      { remove: false, strike: "limit" },
    ]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
  it("Remove alone removes with no strike", () => {
    const { onAction } = bar();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onAction).toHaveBeenCalledWith({ remove: true, strike: null });
  });
  it("with 'also remove' on, a strike carries the removal in one call", () => {
    const { onAction } = bar();
    fireEvent.click(screen.getByRole("checkbox", { name: "Also remove it when adding a strike" }));
    fireEvent.click(screen.getByRole("button", { name: "Warn" }));
    expect(onAction).toHaveBeenCalledWith({ remove: true, strike: "warn" });
    expect(onAction).toHaveBeenCalledTimes(1);
  });
  it("asks before Suspend and Ban, keeps the removal choice, and lets you cancel", () => {
    const { onAction } = bar();
    fireEvent.click(screen.getByRole("checkbox", { name: "Also remove it when adding a strike" }));
    fireEvent.click(screen.getByRole("button", { name: "Suspend 14 days" }));
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByText("Suspend @dana for 14 days?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Suspend @dana for 14 days?")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ban" }));
    expect(screen.getByText("Ban @dana for good?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, ban" }));
    expect(onAction).toHaveBeenCalledWith({ remove: true, strike: "ban" });
  });
  it("ignores presses while busy", () => {
    const { onAction, onDismiss } = bar({ busy: true });
    fireEvent.click(screen.getByRole("button", { name: "Warn" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onAction).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe("safety components", () => {
  it("render without development warnings", () => {
    vi.stubEnv("NODE_ENV", "development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    wrap(
      <>
        <RadioRow label="A" description="b" checked onChange={() => {}} />
        {sheet()}
        <MutedCollapse phrase="x">Hi</MutedCollapse>
        <ActionMenu
          label="More"
          items={[{ id: "a", label: "Report", icon: "flag", onPress() {} }]}
        />
        <NoticeBanner message="Hello" onDismiss={() => {}} />
        <ModCaseCard
          preview="p"
          topReason="r"
          reportCount={2}
          username="u_1"
          strikes={0}
          onPress={() => {}}
        />
        <ModActionBar username="u_1" suggested="warn" onAction={() => {}} onDismiss={() => {}} />
        <ProfileHeader
          name="D"
          handle="d"
          followState="none"
          onFollow={() => {}}
          followers={0}
          following={0}
          onOpenFollowers={() => {}}
          onOpenFollowing={() => {}}
          state="blocked_by_me"
          onUnblock={() => {}}
        />
      </>,
    );
    const messages = [...warn.mock.calls, ...error.mock.calls].map((call) => String(call[0]));
    expect(messages.filter((m) => m.includes("tamagui"))).toEqual([]);
  });
});
