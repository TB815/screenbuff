// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pickCardWidth } from "./components/PickCard";
import {
  HiddenPickRow,
  JustWatchCredit,
  PickCard,
  PickRow,
  RecsStatsPanel,
  UIProvider,
} from "./index";

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

const card = () => ({
  title: "The Quiet Ferry",
  year: 2021,
  kind: "film" as const,
  reason: "Because you loved Harbour Lights",
  watchLabel: "On Netflix",
  onPress: vi.fn(),
  onNotInterested: vi.fn(),
  onAlreadySeen: vi.fn(),
});

describe("PickCard", () => {
  it("shows title, year, reason and watch label", () => {
    wrap(<PickCard {...card()} />);
    expect(screen.getAllByText("The Quiet Ferry").length).toBeGreaterThan(0);
    expect(screen.getByText("2021")).toBeTruthy();
    expect(screen.getByText("Because you loved Harbour Lights")).toBeTruthy();
    expect(screen.getByText("On Netflix")).toBeTruthy();
  });
  it("gives the buttons exact screen-reader names and fires callbacks", () => {
    const c = card();
    wrap(<PickCard {...c} />);
    fireEvent.click(screen.getByRole("button", { name: "Not interested in The Quiet Ferry" }));
    fireEvent.click(screen.getByRole("button", { name: "Already seen The Quiet Ferry" }));
    expect(c.onNotInterested).toHaveBeenCalledTimes(1);
    expect(c.onAlreadySeen).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Not interested")).toBeTruthy();
    expect(screen.getByText("Already seen")).toBeTruthy();
  });
  it("opens the title from the poster", () => {
    const c = card();
    wrap(<PickCard {...c} />);
    fireEvent.click(screen.getByRole("button", { name: /Quiet Ferry, Film poster/ }));
    expect(c.onPress).toHaveBeenCalledTimes(1);
  });
  it("grows with bigger text, up to 200, so the button labels fit", () => {
    expect(pickCardWidth(1)).toBe(140);
    expect(pickCardWidth(0.85)).toBe(140);
    expect(pickCardWidth(1.3)).toBe(182);
    expect(pickCardWidth(2)).toBe(200);
  });
  it("disables the buttons while busy", () => {
    const c = card();
    wrap(<PickCard {...c} busy />);
    fireEvent.click(screen.getByRole("button", { name: "Not interested in The Quiet Ferry" }));
    expect(c.onNotInterested).not.toHaveBeenCalled();
  });
});

describe("PickRow and JustWatchCredit", () => {
  it("renders heading, intro, cards, footer and the credit", () => {
    wrap(
      <PickRow
        heading="Popular right now"
        intro="Rate a few titles you've watched to make these picks personal."
        items={[{ key: "a", ...card() }]}
        footer={<span>Want something bolder?</span>}
      />,
    );
    expect(screen.getByRole("heading", { name: "Popular right now" })).toBeTruthy();
    expect(screen.getByText("Rate a few titles you've watched to make these picks personal.")).toBeTruthy();
    expect(screen.getAllByText("The Quiet Ferry").length).toBeGreaterThan(0);
    expect(screen.getByText("Want something bolder?")).toBeTruthy();
    expect(screen.getByText("Where to watch: data from JustWatch.")).toBeTruthy();
  });
  it("credit renders on its own", () => {
    wrap(<JustWatchCredit />);
    expect(screen.getByText("Where to watch: data from JustWatch.")).toBeTruthy();
  });
});

describe("HiddenPickRow", () => {
  it("has an Undo button named for the title", () => {
    const onUndo = vi.fn();
    wrap(<HiddenPickRow title="The Quiet Ferry" year={2021} markLabel="Not interested" onUndo={onUndo} />);
    expect(screen.getByText("Not interested")).toBeTruthy();
    expect(screen.getByText("Undo")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo for The Quiet Ferry" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});

const z = { shown: 0, tapped: 0, not_interested: 0, already_seen: 0, wins: 0, misses: 0, still_open: 0 };
describe("RecsStatsPanel", () => {
  it("shows sections, columns, windows and the win rate from winRate", () => {
    const winRate = vi.fn((s: typeof z) => (s.wins + s.misses === 0 ? "—" : "50%"));
    wrap(
      <RecsStatsPanel
        stats={{
          safe: { "30": { ...z, shown: 10, wins: 1, misses: 1 }, "90": z },
          bold: { "30": z, "90": z },
        }}
        winRate={winRate}
      />,
    );
    expect(screen.getByText("Safe picks")).toBeTruthy();
    expect(screen.getByText("Bold picks")).toBeTruthy();
    expect(screen.getAllByText("Last 30 days").length).toBe(2);
    expect(screen.getAllByText("Last 90 days").length).toBe(2);
    for (const col of ["Win rate", "Shown", "Tapped", "Not interested", "Already seen", "Still open"]) {
      expect(screen.getAllByText(col).length).toBe(2);
    }
    expect(screen.getAllByText("—").length).toBe(3);
    expect(screen.getAllByText("50%").length).toBe(1);
    expect(winRate).toHaveBeenCalled();
  });
});
