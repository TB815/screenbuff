// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Badge,
  Chip,
  EmptyState,
  Icon,
  IconButton,
  Poster,
  RatingDisplay,
  RatingHistogram,
  RatingInput,
  ReviewCard,
  Sheet,
  Skeleton,
  Switch,
  Tabs,
  TextArea,
  UIProvider,
} from "./index";
import { ratingFromPosition } from "./components/RatingInput";

// jsdom has no Web Animations API; Skeleton pulses with element.animate.
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

describe("RatingInput", () => {
  const slider = () => screen.getByLabelText("Your rating");

  it("arrow-right steps up by half a star", () => {
    const onChange = vi.fn();
    wrap(<RatingInput value={3} onChange={onChange} />);
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith(3.5);
  });
  it("stays at 5 on arrow-right and at 0.5 on arrow-left", () => {
    const up = vi.fn();
    wrap(<RatingInput value={5} onChange={up} />);
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    expect(up).toHaveBeenLastCalledWith(5);
    cleanup();
    const down = vi.fn();
    wrap(<RatingInput value={0.5} onChange={down} />);
    fireEvent.keyDown(slider(), { key: "ArrowLeft" });
    expect(down).toHaveBeenLastCalledWith(0.5);
  });
  it("starts at half a star from unrated", () => {
    const onChange = vi.fn();
    wrap(<RatingInput value={null} onChange={onChange} />);
    fireEvent.keyDown(slider(), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith(0.5);
  });
  it("is an adjustable slider with a stars value text", () => {
    wrap(<RatingInput value={4.5} onChange={() => {}} />);
    const s = slider();
    expect(s.getAttribute("role")).toBe("slider");
    expect(s.getAttribute("aria-valuetext")).toBe("4.5 stars");
    expect(s.getAttribute("aria-valuenow")).toBe("4.5");
    expect(s.getAttribute("tabindex")).toBe("0");
  });
  // Web: the stars sit 100px from the page's left edge and are 200px wide.
  const placeStars = (el: HTMLElement) => {
    el.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 0,
        width: 200,
        height: 40,
        right: 300,
        bottom: 40,
        x: 100,
        y: 0,
      }) as DOMRect;
  };
  it("a mouse click on the web picks the half star under the pointer", () => {
    const onChange = vi.fn();
    wrap(<RatingInput value={null} onChange={onChange} />);
    placeStars(slider());
    fireEvent.mouseDown(slider(), { clientX: 200, buttons: 1 });
    expect(onChange).toHaveBeenCalledWith(2.5);
  });
  it("dragging with the mouse button held moves the rating", () => {
    const onChange = vi.fn();
    wrap(<RatingInput value={2.5} onChange={onChange} />);
    placeStars(slider());
    fireEvent.mouseMove(slider(), { clientX: 299, buttons: 1 });
    expect(onChange).toHaveBeenLastCalledWith(5);
    onChange.mockClear();
    fireEvent.mouseMove(slider(), { clientX: 150, buttons: 0 });
    expect(onChange).not.toHaveBeenCalled();
  });
  it("picks the half star under the finger", () => {
    expect(ratingFromPosition(0, 200)).toBe(0.5);
    expect(ratingFromPosition(1, 200)).toBe(0.5);
    expect(ratingFromPosition(100, 200)).toBe(2.5);
    expect(ratingFromPosition(101, 200)).toBe(3);
    expect(ratingFromPosition(199, 200)).toBe(5);
    expect(ratingFromPosition(400, 200)).toBe(5);
    expect(ratingFromPosition(-20, 200)).toBe(0.5);
    expect(ratingFromPosition(50, 0)).toBe(0.5);
  });
});

describe("RatingDisplay", () => {
  it("says Not rated yet when there is no value", () => {
    wrap(<RatingDisplay value={null} />);
    expect(screen.getByLabelText("Not rated yet")).toBeTruthy();
  });
  it("reads the rating out of 5 and can show the number and count", () => {
    wrap(<RatingDisplay value={4.5} showValue count="12k ratings" />);
    expect(screen.getByLabelText("Rated 4.5 out of 5")).toBeTruthy();
    expect(screen.getByText("4.5 · 12k ratings")).toBeTruthy();
  });
});

describe("Poster", () => {
  it("draws the title and a TV poster label when there is no image", () => {
    wrap(<Poster title="Harbor Lights" kind="tv" />);
    expect(screen.getByLabelText("Harbor Lights, TV poster")).toBeTruthy();
    expect(screen.getByText("Harbor Lights")).toBeTruthy();
    expect(screen.getByText("TV")).toBeTruthy();
  });
  it("labels films and presses when given onPress", () => {
    const onPress = vi.fn();
    wrap(<Poster title="The Long Intermission" kind="film" onPress={onPress} />);
    const p = screen.getByLabelText("The Long Intermission, Film poster");
    fireEvent.click(p);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("RatingHistogram", () => {
  it("marks 4 stars as the most common rating", () => {
    wrap(<RatingHistogram counts={[0, 0, 0, 1, 2, 3, 5, 9, 4, 1]} />);
    expect(screen.getByLabelText("Ratings: most common is 4 stars")).toBeTruthy();
    expect(screen.getByTestId("histogram-top-8")).toBeTruthy();
  });
  it("handles no ratings at all", () => {
    wrap(<RatingHistogram counts={[0, 0, 0, 0, 0, 0, 0, 0, 0, 0]} />);
    expect(screen.getByLabelText("No ratings yet")).toBeTruthy();
  });
});

describe("ReviewCard", () => {
  const base = {
    author: "Dana Okafor",
    date: "Watched Mar 2",
    rating: 4.5,
    text: "Slow, strange, and worth every minute.",
    likes: 128,
  };
  it("shows the text, rating and likes", () => {
    wrap(<ReviewCard {...base} />);
    expect(screen.getByText(base.text)).toBeTruthy();
    expect(screen.getByLabelText("Rated 4.5 out of 5")).toBeTruthy();
    expect(screen.getByText("128")).toBeTruthy();
  });
  it("hides spoiler text until the cover is pressed", () => {
    wrap(<ReviewCard {...base} spoiler />);
    expect(screen.queryByText(base.text)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Contains spoilers. Tap to show." }));
    expect(screen.getByText(base.text)).toBeTruthy();
  });
  it("says when a spoiler is uncovered, so its text can be fetched then", () => {
    const onReveal = vi.fn();
    wrap(<ReviewCard {...base} text="" spoiler onReveal={onReveal} />);
    expect(onReveal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Contains spoilers. Tap to show." }));
    expect(onReveal).toHaveBeenCalledTimes(1);
  });
  it("puts the cover back when the spoiler's text can't be fetched", async () => {
    wrap(<ReviewCard {...base} text="" spoiler onReveal={() => Promise.reject(new Error("x"))} />);
    const cover = { name: "Contains spoilers. Tap to show." };
    fireEvent.click(screen.getByRole("button", cover));
    expect(screen.queryByRole("button", cover)).toBeNull();
    expect(await screen.findByRole("button", cover)).toBeTruthy();
  });
  it("links to the review's own page only when it has one", () => {
    const { unmount } = wrap(<ReviewCard {...base} />);
    expect(screen.queryByRole("link")).toBeNull();
    unmount();
    wrap(<ReviewCard {...base} href="/review/7" />);
    expect(
      screen.getByRole("link", { name: "Comments on Dana Okafor's review" }).getAttribute("href"),
    ).toBe("/review/7");
  });
  it("lets the app open the review itself, where links do nothing", () => {
    const onOpen = vi.fn();
    wrap(<ReviewCard {...base} href="/review/7" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("link"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
  it("likes and reports", () => {
    const onLike = vi.fn();
    const onReport = vi.fn();
    wrap(<ReviewCard {...base} onLike={onLike} onReport={onReport} liked />);
    const like = screen.getByRole("button", { name: "Like" });
    expect(like.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(like);
    fireEvent.click(screen.getByRole("button", { name: "Report" }));
    expect(onLike).toHaveBeenCalledTimes(1);
    expect(onReport).toHaveBeenCalledTimes(1);
  });
  it("has no like button on your own review, only the count", () => {
    wrap(<ReviewCard {...base} likes={1} canLike={false} />);
    expect(screen.queryByRole("button", { name: "Like" })).toBeNull();
    expect(screen.getByText("1 like")).toBeTruthy();
  });
  it("shows the imported badge and sticker", () => {
    wrap(<ReviewCard {...base} imported sticker="fan favorite" />);
    expect(screen.getByText("Imported")).toBeTruthy();
    expect(screen.getByText("fan favorite")).toBeTruthy();
  });
});

describe("Sheet", () => {
  it("renders nothing when closed", () => {
    wrap(
      <Sheet open={false} title="What did you think?" onClose={() => {}}>
        <span>inside</span>
      </Sheet>,
    );
    expect(screen.queryByText("inside")).toBeNull();
  });
  it("is a labelled dialog that closes by button, Escape and backdrop", () => {
    const onClose = vi.fn();
    wrap(
      <Sheet open title="What did you think?" onClose={onClose}>
        <span>inside</span>
      </Sheet>,
    );
    expect(screen.getByRole("dialog", { name: "What did you think?" })).toBeTruthy();
    expect(screen.getByText("inside")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByTestId("sheet-backdrop"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("small components", () => {
  it("Tabs select on press and mark the selected tab", () => {
    const onChange = vi.fn();
    wrap(<Tabs items={["Reviews", "Episodes"]} value="Reviews" onChange={onChange} />);
    expect(screen.getByRole("tab", { name: "Reviews" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Episodes" }));
    expect(onChange).toHaveBeenCalledWith("Episodes");
  });
  it("Switch toggles", () => {
    const onChange = vi.fn();
    wrap(<Switch label="Contains spoilers" checked={false} onChange={onChange} />);
    const s = screen.getByRole("switch", { name: "Contains spoilers" });
    expect(s.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(s);
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it("Switch does nothing while disabled", () => {
    const onChange = vi.fn();
    wrap(<Switch label="Private account" checked disabled onChange={onChange} />);
    const s = screen.getByRole("switch", { name: "Private account" });
    expect(s.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(s);
    expect(onChange).not.toHaveBeenCalled();
  });
  it("Chip is a pressed-state button", () => {
    const onPress = vi.fn();
    wrap(
      <Chip selected icon="check" onPress={onPress}>
        On my services
      </Chip>,
    );
    const c = screen.getByRole("button", { name: "On my services" });
    expect(c.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(c);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("IconButton has a label, count and 44pt target", () => {
    const onPress = vi.fn();
    wrap(<IconButton icon="heart" label="Like" count={12} onPress={onPress} />);
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText("12")).toBeTruthy();
  });
  it("Icon is hidden unless it has a label", () => {
    wrap(
      <>
        <Icon name="star" label="Rate" />
        <Icon name="flag" />
      </>,
    );
    expect(screen.getByLabelText("Rate")).toBeTruthy();
  });
  it("Badge shows its default text; film and tv tags are text", () => {
    wrap(
      <>
        <Badge kind="founding" />
        <Badge kind="tv">TV · 3 SEASONS</Badge>
      </>,
    );
    expect(screen.getByText("Founding member")).toBeTruthy();
    expect(screen.getByText("TV · 3 SEASONS")).toBeTruthy();
  });
  it("TextArea is a labelled multi-line field", () => {
    const onChange = vi.fn();
    wrap(<TextArea label="Review" review value="" onChange={onChange} />);
    const t = screen.getByLabelText("Review") as HTMLTextAreaElement;
    expect(t.tagName).toBe("TEXTAREA");
    fireEvent.change(t, { target: { value: "Great" } });
    expect(onChange).toHaveBeenCalledWith("Great");
  });
  it("EmptyState shows title, text and action", () => {
    wrap(
      <EmptyState title="Nothing logged yet" action={<Chip>Find something</Chip>}>
        Rate the last thing you watched.
      </EmptyState>,
    );
    expect(screen.getByText("Nothing logged yet")).toBeTruthy();
    expect(screen.getByText("Rate the last thing you watched.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find something" })).toBeTruthy();
  });
  it("Skeleton renders without announcing itself", () => {
    const { container } = wrap(<Skeleton width={88} poster />);
    expect(container.querySelector("[aria-hidden='true']")).toBeTruthy();
  });
});
