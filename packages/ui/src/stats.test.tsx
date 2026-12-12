// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BarList,
  Chip,
  ShareSheet,
  StatTile,
  StatsView,
  UIProvider,
  WrappedCard,
  WRAPPED_ENTRY_ID,
  WrappedPlayer,
  type StatsViewData,
  type WrappedSlideData,
} from "./index";

Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

const full: StatsViewData = {
  films: 214,
  shows: 31,
  hours: "412h",
  ratingCounts: [1, 2, 4, 9, 14, 22, 38, 51, 44, 29],
  genres: [
    { label: "Comedy", value: 64 },
    { label: "Drama", value: 51 },
  ],
  actors: [{ label: "Dana Okafor", value: 6 }],
  directors: [{ label: "Sam Lee", value: 3 }],
  movieTv: [
    { label: "Movies", value: 286 },
    { label: "TV", value: 126 },
  ],
  months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
};
const empty: StatsViewData = {
  films: 0,
  shows: 0,
  hours: "0h",
  ratingCounts: new Array(10).fill(0),
  genres: [],
  actors: [],
  directors: [],
  movieTv: [
    { label: "Movies", value: 0 },
    { label: "TV", value: 0 },
  ],
  months: null,
};
const view = (over: Partial<React.ComponentProps<typeof StatsView>> = {}) => (
  <StatsView
    stats={full}
    year={null}
    years={[2026, 2025]}
    onYearChange={() => {}}
    isOwn
    {...over}
  />
);

describe("StatTile and BarList", () => {
  it("shows the value and label", () => {
    wrap(<StatTile value="412h" label="Watched" tone="accent" />);
    expect(screen.getByText("412h")).toBeTruthy();
    expect(screen.getByText("Watched")).toBeTruthy();
  });
  it("lists each bar with its count", () => {
    wrap(
      <BarList
        items={[
          { label: "Comedy", value: 64 },
          { label: "Drama", value: 51 },
        ]}
      />,
    );
    expect(screen.getByText("Comedy")).toBeTruthy();
    expect(screen.getByText("51")).toBeTruthy();
  });
  it("keeps bars that share a label (two actors with the same name)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    wrap(
      <BarList
        items={[
          { label: "Chris Evans", value: 9 },
          { label: "Chris Evans", value: 4 },
        ]}
      />,
    );
    expect(screen.getAllByText("Chris Evans")).toHaveLength(2);
    expect(error.mock.calls.flat().join(" ")).not.toMatch(/same key/);
    error.mockRestore();
  });
  it("copes with an empty list", () => {
    wrap(<BarList items={[]} />);
  });
});

describe("Chip layout", () => {
  it("keeps a 44pt tap target but lays out at the pill height, with the focus ring on the pill", () => {
    wrap(<Chip>Story</Chip>);
    const button = screen.getByRole("button", { name: "Story" });
    expect(getComputedStyle(button).marginTop).toBe("-4px");
    expect(getComputedStyle(button).marginBottom).toBe("-4px");
    expect(getComputedStyle(button).height).toBe("44px");
    const pill = screen.getByTestId("chip-pill");
    expect(getComputedStyle(pill).height).toBe("36px");
    expect(pill.getAttribute("data-focused")).toBeNull();
    fireEvent.focus(button);
    expect(pill.getAttribute("data-focused")).toBe("true");
    expect(getComputedStyle(pill).outlineWidth).toBe("2px");
    expect(getComputedStyle(button).outlineWidth).not.toBe("2px");
  });
});

describe("WrappedCard", () => {
  it("shows overline, value, label and sticker", () => {
    wrap(
      <WrappedCard
        tone="accent"
        overline="Your 2026"
        value="245"
        label="logged"
        sticker="top 4%"
      />,
    );
    for (const t of ["Your 2026", "245", "logged", "top 4%"])
      expect(screen.getByText(t)).toBeTruthy();
  });
});

describe("StatsView", () => {
  it("shows every section for a full year of data", () => {
    wrap(view());
    for (const t of [
      "Films",
      "Shows",
      "Watched",
      "How you rate",
      "Top genres",
      "Favorite actors",
      "Favorite directors",
      "Movies vs TV",
      "Hours watched",
    ])
      expect(screen.getByText(t)).toBeTruthy();
    expect(screen.queryByText("Month by month")).toBeNull();
  });
  it("names the owner to a visitor", () => {
    wrap(view({ isOwn: false, ownerFirstName: "Dana" }));
    expect(screen.getByText("How Dana rates")).toBeTruthy();
    expect(screen.queryByText("How you rate")).toBeNull();
  });
  it("leaves out sections with nothing in them", () => {
    wrap(
      view({
        stats: {
          ...full,
          genres: [],
          actors: [],
          directors: [],
          ratingCounts: new Array(10).fill(0),
        },
      }),
    );
    for (const t of ["Top genres", "Favorite actors", "Favorite directors", "How you rate"])
      expect(screen.queryByText(t)).toBeNull();
    expect(screen.getByText("Movies vs TV")).toBeTruthy();
  });
  it("shows Month by month for a single year only", () => {
    wrap(view({ year: 2026, stats: full }));
    expect(screen.getByText("Month by month")).toBeTruthy();
  });
  it("says nothing is logged yet, differently for the owner and a visitor", () => {
    wrap(view({ stats: empty, years: [] }));
    expect(screen.getByText("Nothing logged yet.")).toBeTruthy();
    expect(screen.getByText("Log something and your stats start here.")).toBeTruthy();
    expect(screen.queryByText("Films")).toBeNull();
    cleanup();
    wrap(view({ stats: empty, years: [], isOwn: false, ownerFirstName: "Dana" }));
    expect(screen.getByText("Nothing logged yet.")).toBeTruthy();
    expect(screen.queryByText("Log something and your stats start here.")).toBeNull();
  });
  it("picks a year, or all time", () => {
    const onYearChange = vi.fn();
    wrap(view({ year: 2026, onYearChange }));
    expect(screen.getByRole("button", { name: "All time" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(screen.getByRole("button", { name: "2026" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "2025" }));
    expect(onYearChange).toHaveBeenCalledWith(2025);
    fireEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(onYearChange).toHaveBeenCalledWith(null);
  });
  it("offers the Wrapped entry card only when given one", () => {
    const onPlay = vi.fn();
    wrap(view({ wrappedEntry: { year: 2026, onPlay } }));
    expect(screen.getByText("Your year, wrapped")).toBeTruthy();
    expect(screen.getByText("Five slides. Takes a minute.")).toBeTruthy();
    expect(screen.getByText("Play")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play your 2026 Wrapped" }).id).toBe(
      WRAPPED_ENTRY_ID,
    );
    fireEvent.click(screen.getByRole("button", { name: "Play your 2026 Wrapped" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    cleanup();
    wrap(view());
    expect(screen.queryByText("Your year, wrapped")).toBeNull();
  });
});

const slides: WrappedSlideData[] = [
  {
    tone: "accent",
    overline: "Your 2026",
    value: "245",
    label: "movies and shows logged",
    sticker: "top 4%",
  },
  { tone: "surface", overline: "Time in the dark", value: "412h", label: "No notes." },
  {
    tone: "accent",
    overline: "That was your year",
    value: "encore",
    label: "Go watch something.",
    last: true,
  },
];

describe("WrappedPlayer", () => {
  it("moves forward and back, and closes after the last slide", () => {
    const onClose = vi.fn();
    wrap(<WrappedPlayer slides={slides} onClose={onClose} onShare={() => {}} />);
    expect(screen.getByText("245")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("412h")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("245")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("245")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("encore")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("has Close, the hint, and a share button on every slide", () => {
    const onClose = vi.fn();
    const onShare = vi.fn();
    wrap(<WrappedPlayer slides={slides} onClose={onClose} onShare={onShare} />);
    expect(screen.getByText("Tap to continue")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Share your Wrapped" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Share this slide" }));
    expect(onShare).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Share your Wrapped" }));
    expect(onShare).toHaveBeenLastCalledWith(2);
    expect(screen.getByRole("button", { name: "Share this slide" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("keeps every button out of the card the tap zones cover", () => {
    wrap(<WrappedPlayer slides={slides} onClose={() => {}} onShare={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const card = screen.getByText("encore").parentElement as HTMLElement;
    for (const n of ["Share your Wrapped", "Share this slide", "Close"])
      expect(card.contains(screen.getByRole("button", { name: n }))).toBe(false);
    // The share button comes after the zones in the same container, so it paints above them.
    const next = screen.getByRole("button", { name: "Next" });
    const share = screen.getByRole("button", { name: "Share your Wrapped" });
    expect(next.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("answers the arrow keys on the web, and stops listening when it closes", () => {
    const { unmount } = wrap(
      <WrappedPlayer slides={slides} onClose={() => {}} onShare={() => {}} />,
    );
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });
    expect(screen.getByText("412h")).toBeTruthy();
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    });
    expect(screen.getByText("245")).toBeTruthy();
    const remove = vi.spyOn(document, "removeEventListener");
    unmount();
    expect(remove).toHaveBeenCalledWith("keydown", expect.any(Function));
  });
});

describe("WrappedPlayer keyboard", () => {
  const press = (key: string, target: EventTarget = document) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  it("closes with Escape", () => {
    const onClose = vi.fn();
    wrap(<WrappedPlayer slides={slides} onClose={onClose} onShare={() => {}} />);
    press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("leaves the keys to a dialog opened on top of it (the share sheet)", () => {
    const onClose = vi.fn();
    wrap(
      <>
        <WrappedPlayer slides={slides} onClose={onClose} onShare={() => {}} />
        <div role="dialog" aria-label="Share card">
          <button type="button">Story</button>
        </div>
      </>,
    );
    const inside = screen.getByRole("button", { name: "Story" });
    press("Escape", inside);
    press("ArrowRight", inside);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText("245")).toBeTruthy();
  });
});

describe("ShareSheet", () => {
  const sheet = (over: Partial<React.ComponentProps<typeof ShareSheet>> = {}) => (
    <ShareSheet
      previewUrl="https://example.test/card.png"
      shape="story"
      onShapeChange={() => {}}
      onShare={() => {}}
      busy={false}
      {...over}
    />
  );
  it("shows the preview and the buttons that were given handlers", () => {
    wrap(sheet({ onDownload: () => {}, onCopyLink: () => {} }));
    expect(screen.getByRole("img", { name: "Card preview" })).toBeTruthy();
    for (const n of ["Share", "Download image", "Copy link"])
      expect(screen.getByRole("button", { name: n })).toBeTruthy();
    cleanup();
    wrap(sheet());
    expect(screen.queryByRole("button", { name: "Download image" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
  });
  it("switches shape and fires the actions", () => {
    const onShapeChange = vi.fn();
    const onShare = vi.fn();
    const onDownload = vi.fn();
    const onCopyLink = vi.fn();
    wrap(sheet({ onShapeChange, onShare, onDownload, onCopyLink }));
    expect(screen.getByRole("button", { name: "Story" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Square" }));
    expect(onShapeChange).toHaveBeenCalledWith("square");
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    fireEvent.click(screen.getByRole("button", { name: "Download image" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onDownload).toHaveBeenCalledTimes(1);
    expect(onCopyLink).toHaveBeenCalledTimes(1);
  });
  it("keeps Copy link usable while busy when asked to", () => {
    const onCopyLink = vi.fn();
    wrap(sheet({ busy: true, copyLinkAlwaysOn: true, onCopyLink }));
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(onCopyLink).toHaveBeenCalledTimes(1);
  });
  it("says how sharing went", () => {
    wrap(sheet({ message: "Saved the image and copied the link." }));
    expect(screen.getByRole("status").textContent).toBe("Saved the image and copied the link.");
    cleanup();
    wrap(sheet({ message: "We couldn't make that card. Try again.", error: true }));
    expect(screen.getByRole("alert").textContent).toBe("We couldn't make that card. Try again.");
    cleanup();
    wrap(sheet());
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("disables everything while busy", () => {
    const onShare = vi.fn();
    const onShapeChange = vi.fn();
    wrap(sheet({ busy: true, onShare, onShapeChange, onDownload: () => {}, onCopyLink: () => {} }));
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    fireEvent.click(screen.getByRole("button", { name: "Square" }));
    expect(onShare).not.toHaveBeenCalled();
    expect(onShapeChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Copy link" }).hasAttribute("disabled")).toBe(true);
    for (const n of ["Story", "Square"])
      expect(screen.getByRole("button", { name: n }).getAttribute("aria-disabled")).toBe("true");
  });
});

describe("stats components", () => {
  it("render without development warnings, and every control is named", () => {
    vi.stubEnv("NODE_ENV", "development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <UIProvider>
        <StatTile value="214" label="Films" />
        <BarList items={[{ label: "Comedy", value: 64 }]} />
        <WrappedCard
          tone="sticker"
          overline="Your top genre"
          value="comedy"
          label="64 of them."
          sticker="x"
        />
        {view({ year: 2026, wrappedEntry: { year: 2026, onPlay: () => {} } })}
        {view({ stats: empty, years: [] })}
        <WrappedPlayer slides={slides} onClose={() => {}} onShare={() => {}} />
        <ShareSheet
          previewUrl="https://example.test/c.png"
          shape="square"
          onShapeChange={() => {}}
          onShare={() => {}}
          onDownload={() => {}}
          onCopyLink={() => {}}
          busy
        />
      </UIProvider>,
    );
    // The only known noise: jsdom has no ResizeObserver, which react-native-web warns about for onLayout.
    const noise = (c: unknown[]) => String(c[0]).includes("ResizeObserver");
    expect(warn.mock.calls.filter((c) => !noise(c))).toEqual([]);
    expect(error.mock.calls.filter((c) => !noise(c))).toEqual([]);
    for (const b of container.querySelectorAll("button"))
      expect((b.getAttribute("aria-label") ?? b.textContent ?? "").trim()).not.toBe("");
    for (const b of document.body.querySelectorAll("button"))
      expect((b.getAttribute("aria-label") ?? b.textContent ?? "").trim()).not.toBe("");
  });
});
