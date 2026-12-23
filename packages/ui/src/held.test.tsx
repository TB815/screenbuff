// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

describe("ModCaseCard for an automatic check", () => {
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
  it("only adds a strike to something already removed", () => {
    const onAction = vi.fn();
    wrap(<ModActionBar kind="removed" username="ann" onAction={onAction} onDismiss={() => {}} />);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Warn" }));
    expect(onAction).toHaveBeenLastCalledWith({ remove: false, strike: "warn" });
  });
});
