// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CommentList,
  HeldNote,
  ListEntryRow,
  ModActionBar,
  ModCaseCard,
  ReviewCard,
  Top5List,
  UIProvider,
} from "./index";

// jsdom has no animations; the loading button spins.
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);
const NOTE = "Only you can see this while we check it.";
const held = { lines: [NOTE], hidden: true };

describe("HeldNote", () => {
  it("shows every line, and nothing at all without any", () => {
    const { rerender } = wrap(
      <HeldNote notes={{ lines: [NOTE, "Call or text 988."], hidden: true }} />,
    );
    expect(screen.getByRole("note")).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(screen.getByText("Call or text 988.")).toBeTruthy();
    rerender(
      <UIProvider>
        <HeldNote notes={{ lines: [], hidden: true }} />
      </UIProvider>,
    );
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("draws the crossed-out eye only for words that are hidden", () => {
    const { rerender } = wrap(<HeldNote notes={held} />);
    expect(screen.getByRole("note").querySelector("svg")).toBeTruthy();
    rerender(
      <UIProvider>
        <HeldNote notes={{ lines: ["Call or text 988."], hidden: false }} />
      </UIProvider>,
    );
    expect(screen.getByRole("note").querySelector("svg")).toBeNull();
    expect(screen.getByText("Call or text 988.")).toBeTruthy();
  });

  it("is part of reviews, comments, list titles and Top 5s", () => {
    wrap(
      <>
        <ReviewCard author="A" date="d" rating={3} text="Text" likes={0} notes={held} />
        <CommentList
          comments={[{ id: 1, author: "B", body: "Hi", time: "1h", canDelete: true, notes: held }]}
          onDelete={() => {}}
        />
        <ListEntryRow title="Heat" kind="film" note="Great" editable={false} notes={held} />
        <Top5List
          show="Show"
          episodes={[{ title: "Pilot", code: "S1 E1", note: "Nice", notes: held }]}
        />
      </>,
    );
    expect(screen.getAllByText(NOTE)).toHaveLength(4);
  });
});

describe("a review that we blurred", () => {
  const WHY = "We blurred this because it may give something away.";
  const card = (onNotSpoiler?: () => Promise<void>) => (
    <ReviewCard
      author="A"
      date="d"
      rating={3}
      text="T"
      likes={0}
      spoiler
      onNotSpoiler={onNotSpoiler}
    />
  );
  it("says why to its author, with a button; nobody else gets either", () => {
    const { rerender } = wrap(card(async () => {}));
    expect(screen.getByText(WHY)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Not a spoiler" })).toBeTruthy();
    rerender(<UIProvider>{card()}</UIProvider>);
    expect(screen.queryByText(WHY)).toBeNull();
    expect(screen.queryByRole("button", { name: "Not a spoiler" })).toBeNull();
  });
  it("saves once, and says so when that fails", async () => {
    let fail = () => {};
    const save = vi.fn(() => new Promise<void>((_, no) => (fail = () => no(new Error("offline")))));
    wrap(card(save));
    const button = () => screen.getByRole("button", { name: "Not a spoiler" });
    fireEvent.click(button());
    fireEvent.click(button());
    expect(save).toHaveBeenCalledTimes(1);
    fail();
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    fireEvent.click(button());
    expect(save).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ModCaseCard for an automatic check", () => {
  it("shows Claude's note, also to a screen reader", () => {
    const note = "Claude thinks: Looks like an ad.";
    wrap(
      <ModCaseCard
        preview="Buy now"
        topReason="Spam"
        reportCount={1}
        note={note}
        username="ann"
        onPress={() => {}}
      />,
    );
    expect(screen.getByText(note)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Claude thinks: Looks like an ad\./ })).toBeTruthy();
  });
  it("says so in place of the number of reports", () => {
    wrap(
      <ModCaseCard
        preview="Buy now"
        topReason="Spam"
        reportCount={0}
        source="Automatic check"
        username="ann"
        onPress={() => {}}
      />,
    );
    expect(screen.getByText("Automatic check")).toBeTruthy();
    expect(screen.queryByText("0 reports")).toBeNull();
    expect(screen.getByRole("button", { name: /Automatic check, @ann/ })).toBeTruthy();
  });
});

describe("ModActionBar for an automatic check", () => {
  it("approves or removes, and a strike always comes with removing", () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    wrap(<ModActionBar kind="check" username="ann" onAction={onAction} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onAction).toHaveBeenLastCalledWith({ remove: true, strike: null });
    fireEvent.click(screen.getByRole("button", { name: "Remove and warn" }));
    expect(onAction).toHaveBeenLastCalledWith({ remove: true, strike: "warn" });
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove and ban" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove and ban" }));
    expect(onAction).toHaveBeenLastCalledWith({ remove: true, strike: "ban" });
  });
  it("only approves or removes the words of someone who may be at risk", () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    wrap(<ModActionBar kind="risk" username="ann" onAction={onAction} onDismiss={onDismiss} />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Approve",
      "Remove",
    ]);
    expect(screen.queryByRole("checkbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onAction.mock.calls).toEqual([[{ remove: true, strike: null }]]);
  });
  it("only adds a strike to something already removed", () => {
    const onAction = vi.fn();
    wrap(<ModActionBar kind="removed" username="ann" onAction={onAction} onDismiss={() => {}} />);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Warn" }));
    expect(onAction).toHaveBeenLastCalledWith({ remove: false, strike: "warn" });
  });
});
