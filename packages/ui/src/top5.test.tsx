// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BestEpisodesList,
  CoachMark,
  DiaryRow,
  PosterRow,
  SearchField,
  TmdbAttribution,
  Top5Editor,
  Top5List,
  UIProvider,
  episodeCode,
} from "./index";
import { dropIndexByHeight } from "./components/DragHandle";
import { dropIndex, moveTo } from "./components/Top5Editor";

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

const two = [
  { id: 1, title: "The Lighthouse Keeper", code: "S2 E7", note: null },
  { id: 2, title: "Low Tide", code: "S1 E4", note: "Quiet and perfect." },
];

describe("episodeCode", () => {
  it("formats season and episode", () => {
    expect(episodeCode(2, 7)).toBe("S2 E7");
  });
});

describe("Top5Editor drag to reorder (phones)", () => {
  it("lands one slot per row height dragged, within the picks", () => {
    expect(dropIndex(0, 10, 76, 3)).toBe(0);
    expect(dropIndex(0, 80, 76, 3)).toBe(1);
    expect(dropIndex(2, -160, 76, 3)).toBe(0);
    expect(dropIndex(1, 1000, 76, 3)).toBe(2);
    expect(dropIndex(1, -1000, 76, 3)).toBe(0);
  });
  it("moves a pick and shifts the ones between", () => {
    expect(moveTo(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveTo(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  });
  it("has no drag grip on the web; Move up and down stay", () => {
    const { container } = wrap(<Top5Editor episodes={two} onChange={() => {}} onAdd={() => {}} />);
    expect(container.querySelector('[data-testid="top5-drag-handle"]')).toBeNull();
    expect(screen.getByLabelText("Move Low Tide up")).toBeTruthy();
  });
});

describe("Top5Editor", () => {
  it("swaps with the pick above when Move up is pressed", () => {
    const onChange = vi.fn();
    wrap(<Top5Editor episodes={two} onChange={onChange} onAdd={() => {}} />);
    fireEvent.click(screen.getByLabelText("Move Low Tide up"));
    expect(onChange).toHaveBeenCalledWith([two[1], two[0]]);
  });
  it("has no up button on slot 1 and no down button on the last pick", () => {
    wrap(<Top5Editor episodes={two} onChange={() => {}} onAdd={() => {}} />);
    expect(screen.queryByLabelText("Move The Lighthouse Keeper up")).toBeNull();
    expect(screen.getByLabelText("Move The Lighthouse Keeper down")).toBeTruthy();
    expect(screen.queryByLabelText("Move Low Tide down")).toBeNull();
  });
  it("shows 3 dashed empty slots for 2 picks", () => {
    const { container } = wrap(<Top5Editor episodes={two} onChange={() => {}} onAdd={() => {}} />);
    expect(container.querySelectorAll('[data-testid="top5-empty-slot"]').length).toBe(3);
  });
  it("calls onAdd from the next empty slot", () => {
    const onAdd = vi.fn();
    wrap(<Top5Editor episodes={two} onChange={() => {}} onAdd={onAdd} />);
    fireEvent.click(screen.getByLabelText("Pick your number 3"));
    expect(onAdd).toHaveBeenCalled();
  });
  it("removes a pick", () => {
    const onChange = vi.fn();
    wrap(<Top5Editor episodes={two} onChange={onChange} onAdd={() => {}} />);
    fireEvent.click(screen.getByLabelText("Remove Low Tide"));
    expect(onChange).toHaveBeenCalledWith([two[0]]);
  });
  it("edits a note, capped at 140 characters, with a counter", () => {
    const onChange = vi.fn();
    wrap(<Top5Editor episodes={two} onChange={onChange} onAdd={() => {}} />);
    expect(screen.getByText("18/140")).toBeTruthy();
    const field = screen.getByLabelText("Note for Low Tide") as HTMLInputElement;
    expect(field.getAttribute("maxlength")).toBe("140");
    fireEvent.change(field, { target: { value: "Better" } });
    expect(onChange).toHaveBeenCalledWith([two[0], { ...two[1], note: "Better" }]);
  });
});

describe("Top5List", () => {
  it("shows ranks, titles, codes and notes", () => {
    wrap(
      <Top5List
        show="Harbor Lights"
        episodes={[{ title: "Low Tide", code: "S1 E4", note: "So good." }]}
      />,
    );
    expect(screen.getByLabelText("Number 1")).toBeTruthy();
    expect(screen.getByText("Low Tide")).toBeTruthy();
    expect(screen.getByText("S1 E4")).toBeTruthy();
    expect(screen.getByText("So good.")).toBeTruthy();
  });
});

describe("BestEpisodesList", () => {
  it("shows the empty copy with no Top 5s", () => {
    wrap(<BestEpisodesList show="Harbor Lights" total={0} episodes={[]} />);
    expect(screen.getByText("No Top 5s yet. Be the first to pick.")).toBeTruthy();
  });
  it("formats the total with a thousands separator", () => {
    wrap(
      <BestEpisodesList
        show="Harbor Lights"
        total={8214}
        episodes={[{ title: "Low Tide", code: "S1 E4", share: 58 }]}
      />,
    );
    expect(screen.getByText(/8,214/)).toBeTruthy();
    expect(screen.getByText("in 58% of Top 5s")).toBeTruthy();
  });
});

describe("BestEpisodesList share", () => {
  it("rounds and clamps the share", () => {
    wrap(
      <BestEpisodesList
        show="X"
        total={5}
        episodes={[
          { title: "A", code: "S1 E1", share: 33.333 },
          { title: "B", code: "S1 E2", share: 140 },
        ]}
      />,
    );
    expect(screen.getByText("in 33% of Top 5s")).toBeTruthy();
    expect(screen.getByText("in 100% of Top 5s")).toBeTruthy();
  });
});

describe("DiaryRow", () => {
  it("labels rewatch and review markers and fires onPress", () => {
    const onPress = vi.fn();
    wrap(
      <DiaryRow
        day="14"
        weekday="Sat"
        title="Past Lives"
        kind="film"
        rating={4.5}
        rewatch
        review
        onPress={onPress}
      />,
    );
    expect(screen.getByLabelText("Rewatch")).toBeTruthy();
    expect(screen.getByLabelText("Has review")).toBeTruthy();
    const row = screen.getByRole("button");
    const name = row.getAttribute("aria-label") ?? "";
    expect(name).toContain("rated 4.5 out of 5");
    expect(name).toContain("rewatch");
    expect(name).toContain("has review");
    expect(name).toContain("film");
    fireEvent.click(row);
    expect(onPress).toHaveBeenCalled();
  });
  it("shows no rating when unrated", () => {
    wrap(<DiaryRow day="2" weekday="Mon" title="Heat" kind="film" rating={null} />);
    expect(screen.queryByLabelText(/^Rated /)).toBeNull();
  });
});

describe("PosterRow", () => {
  it("has a heading and a poster per item", () => {
    const onPress = vi.fn();
    wrap(
      <PosterRow
        title="Popular this week"
        items={[
          { key: "a", title: "Heat", kind: "film", onPress },
          { key: "b", title: "Harbor Lights", kind: "tv" },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Popular this week" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Heat, Film poster"));
    expect(onPress).toHaveBeenCalled();
    expect(screen.getByLabelText("Harbor Lights, TV poster")).toBeTruthy();
  });
});

describe("SearchField", () => {
  it("renders the search icon as a real svg with a path", () => {
    const { container } = wrap(<SearchField value="" onChangeText={() => {}} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.querySelector("path")).not.toBeNull();
  });
  it("has the default label and reports typing", () => {
    const onChangeText = vi.fn();
    wrap(<SearchField value="" onChangeText={onChangeText} />);
    fireEvent.change(screen.getByLabelText("Search movies, shows and people"), {
      target: { value: "heat" },
    });
    expect(onChangeText).toHaveBeenCalledWith("heat");
  });
  it("shows a clear button only when there is text", () => {
    const onChangeText = vi.fn();
    wrap(<SearchField value="" onChangeText={onChangeText} />);
    expect(screen.queryByLabelText("Clear search")).toBeNull();
    cleanup();
    wrap(<SearchField value="heat" onChangeText={onChangeText} />);
    fireEvent.click(screen.getByLabelText("Clear search"));
    expect(onChangeText).toHaveBeenCalledWith("");
  });
  it("submits on Enter", () => {
    const onSubmit = vi.fn();
    wrap(<SearchField value="heat" onChangeText={() => {}} onSubmit={onSubmit} />);
    fireEvent.keyDown(screen.getByLabelText("Search movies, shows and people"), {
      key: "Enter",
    });
    expect(onSubmit).toHaveBeenCalled();
  });
});

describe("CoachMark", () => {
  it("shows the tip and dismisses", () => {
    const onDismiss = vi.fn();
    wrap(
      <CoachMark title="Rate it" onDismiss={onDismiss}>
        Tap a star.
      </CoachMark>,
    );
    expect(screen.getByText("Rate it")).toBeTruthy();
    expect(screen.getByText("Tap a star.")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Dismiss tip"));
    expect(onDismiss).toHaveBeenCalled();
  });
});

describe("TmdbAttribution", () => {
  it("renders the exact attribution text", () => {
    wrap(<TmdbAttribution />);
    expect(
      screen.getByText("This product uses the TMDB API but is not endorsed or certified by TMDB."),
    ).toBeTruthy();
    expect(screen.getByText("TMDB")).toBeTruthy();
  });
});

describe("dropIndexByHeight", () => {
  const heights = [100, 200, 100];
  it("passes a row once the drag is halfway over it", () => {
    expect(dropIndexByHeight(0, 90, heights, 8)).toBe(0);
    expect(dropIndexByHeight(0, 110, heights, 8)).toBe(1);
    expect(dropIndexByHeight(0, 265, heights, 8)).toBe(2);
    expect(dropIndexByHeight(2, -110, heights, 8)).toBe(1);
    expect(dropIndexByHeight(1, -60, heights, 8)).toBe(0);
  });
  it("stops at the ends and stays put without a drag", () => {
    expect(dropIndexByHeight(1, 5000, heights, 8)).toBe(2);
    expect(dropIndexByHeight(1, -5000, heights, 8)).toBe(0);
    expect(dropIndexByHeight(1, 0, heights, 8)).toBe(1);
  });
});
