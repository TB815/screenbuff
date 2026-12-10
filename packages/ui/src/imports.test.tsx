// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DiaryRow,
  ImportProgressCard,
  ImportSourceCard,
  ReviewCard,
  UIProvider,
  UnmatchedRow,
} from "./index";

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

describe("ImportSourceCard", () => {
  it("shows the Letterboxd name, how-to text and a Choose file button", () => {
    const onChoose = vi.fn();
    wrap(<ImportSourceCard source="letterboxd" onChoose={onChoose} />);
    expect(screen.getByText("Letterboxd")).toBeTruthy();
    expect(
      screen.getByText(
        "On letterboxd.com, open Settings → Data → Export your data. You'll get a .zip file. Choose it here.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose file" }));
    expect(onChoose).toHaveBeenCalledTimes(1);
  });
  it("shows the IMDb and Trakt how-to text", () => {
    wrap(<ImportSourceCard source="imdb" />);
    expect(
      screen.getByText(
        "On imdb.com, open Your ratings, then the ⋯ menu → Export. You'll get a .csv file. Your watchlist exports the same way.",
      ),
    ).toBeTruthy();
    cleanup();
    wrap(<ImportSourceCard source="trakt" />);
    expect(
      screen.getByText(
        "On trakt.tv, open Settings → Data and export your data. You'll get a .zip file. Choose it here.",
      ),
    ).toBeTruthy();
  });
  it("shows Coming soon and no button when comingSoon", () => {
    wrap(<ImportSourceCard source="serializd" comingSoon />);
    expect(screen.getByText("Serializd")).toBeTruthy();
    expect(screen.getByText("Coming soon")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("ImportProgressCard", () => {
  it("shows the summary, a progress bar and Stop import while running", () => {
    const onCancel = vi.fn();
    wrap(
      <ImportProgressCard
        summary="Importing: 40 of 100 done"
        done={40}
        total={100}
        running
        onCancel={onCancel}
      />,
    );
    expect(screen.getByText("Importing: 40 of 100 done")).toBeTruthy();
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    fireEvent.click(screen.getByRole("button", { name: "Stop import" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it("hides Stop import when finished", () => {
    wrap(<ImportProgressCard summary="All done" done={100} total={100} running={false} />);
    expect(screen.getByText("All done")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop import" })).toBeNull();
  });
  it("copes with an empty total", () => {
    wrap(<ImportProgressCard summary="Starting" done={0} total={0} running />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  });
});

describe("UnmatchedRow", () => {
  it("shows the name and year, with labelled Find and Skip buttons", () => {
    const onFind = vi.fn();
    const onSkip = vi.fn();
    wrap(<UnmatchedRow name="Heat" year={1995} onFind={onFind} onSkip={onSkip} />);
    expect(screen.getByText("Heat")).toBeTruthy();
    expect(screen.getByText("1995")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Find Heat"));
    fireEvent.click(screen.getByLabelText("Skip Heat"));
    expect(screen.getByText("Find it")).toBeTruthy();
    expect(screen.getByText("Skip")).toBeTruthy();
    expect(onFind).toHaveBeenCalledTimes(1);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
  it("omits the year when unknown", () => {
    wrap(<UnmatchedRow name="Untitled" year={null} onFind={() => {}} onSkip={() => {}} />);
    expect(screen.getByText("Untitled")).toBeTruthy();
    expect(screen.queryByText("null")).toBeNull();
  });
});

describe("Imported label", () => {
  it("shows on DiaryRow only when imported", () => {
    const base = { day: "14", weekday: "Sat", title: "Heat", kind: "film", rating: 4 } as const;
    wrap(<DiaryRow {...base} imported />);
    expect(screen.getByText("Imported")).toBeTruthy();
    cleanup();
    wrap(<DiaryRow {...base} />);
    expect(screen.queryByText("Imported")).toBeNull();
  });
  it("shows on ReviewCard when imported", () => {
    wrap(<ReviewCard author="Dana" date="Mar 2" rating={4} text="Great" likes={0} imported />);
    expect(screen.getByText("Imported")).toBeTruthy();
  });
});

describe("ImportSourceCard guards", () => {
  it("never offers Serializd, even without comingSoon", () => {
    wrap(<ImportSourceCard source="serializd" onChoose={() => {}} />);
    expect(screen.getByText("Coming soon")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Choose file" })).toBeNull();
  });
  it("has no button when there is nothing to call", () => {
    wrap(<ImportSourceCard source="imdb" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
