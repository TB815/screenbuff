// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedItemNative } from "./components/FeedItemNative";
import { spokenVotes } from "./components/IdeaRow";
import {
  CommentList,
  FeedItem,
  IdeaForm,
  IdeaRow,
  MoreStats,
  ReportSheet,
  ReviewCard,
  SupporterPerks,
  UIProvider,
  type MoreStatsData,
} from "./index";

// jsdom has no Web Animations API (the report sheet slides in with element.animate).
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

const row = (over: Partial<React.ComponentProps<typeof IdeaRow>> = {}) => (
  <IdeaRow
    title="A light mode"
    href="/ideas/7"
    votes={42}
    voted={false}
    onVote={() => {}}
    status="Planned"
    author="@movie_fan"
    {...over}
  />
);

describe("IdeaRow", () => {
  it("shows the title, count, status and author, linking to the idea", () => {
    wrap(row());
    expect(screen.getByRole("link", { name: "A light mode" }).getAttribute("href")).toBe(
      "/ideas/7",
    );
    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("Planned")).toBeTruthy();
    expect(screen.getByText("@movie_fan")).toBeTruthy();
    expect(screen.queryByText("Supporter")).toBeNull();
  });
  it("votes", () => {
    const onVote = vi.fn();
    wrap(row({ onVote }));
    const button = screen.getByRole("button", { name: "Vote for A light mode" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);
    expect(onVote).toHaveBeenCalledTimes(1);
  });
  it("takes a vote back", () => {
    wrap(row({ voted: true }));
    const button = screen.getByRole("button", { name: "Remove your vote for A light mode" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });
  it("ignores presses while a vote is saving", () => {
    const onVote = vi.fn();
    wrap(row({ onVote, voting: true }));
    const button = screen.getByRole("button", { name: "Vote for A light mode" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(onVote).not.toHaveBeenCalled();
  });
  it("says the count aloud", () => {
    wrap(row({ votes: 1 }));
    expect(screen.getByRole("group", { name: "1 vote" })).toBeTruthy();
    cleanup();
    wrap(row({ votes: 1234 }));
    expect(screen.getByRole("group", { name: "1,234 votes" })).toBeTruthy();
    expect(screen.getByText("1,234")).toBeTruthy();
  });
  it("says the count on phones too, without changing the button's name", () => {
    // Android adds an accessibility value to the spoken name; a hint is read after it instead.
    expect(spokenVotes("android", "42 votes")).toEqual({ accessibilityHint: "42 votes" });
    expect(spokenVotes("ios", "42 votes")).toEqual({ accessibilityHint: "42 votes" });
    expect(spokenVotes("web", "42 votes")).toEqual({});
  });
  it("shows the Supporter badge beside a supporter", () => {
    wrap(row({ supporter: true }));
    expect(screen.getByText("Supporter")).toBeTruthy();
  });
});

describe("IdeaForm", () => {
  const title = () => screen.getByLabelText("Idea");
  const details = () => screen.getByLabelText("Details");
  const send = () => screen.getByRole("button", { name: "Suggest an idea" });
  const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

  it("shows its labels and counters, and needs a title", () => {
    wrap(<IdeaForm onSubmit={async () => {}} />);
    expect(screen.getByText("Idea")).toBeTruthy();
    expect(screen.getByText("Details")).toBeTruthy();
    expect(screen.getByText("0/80")).toBeTruthy();
    expect(screen.getByText("0/1000")).toBeTruthy();
    expect(send().hasAttribute("disabled")).toBe(true);
    type(title(), "   ");
    expect(send().hasAttribute("disabled")).toBe(true);
  });
  it("stops at 80 and 1,000 characters and says why", () => {
    wrap(<IdeaForm onSubmit={async () => {}} />);
    expect(title().getAttribute("maxlength")).toBe("80");
    expect(details().getAttribute("maxlength")).toBe("1000");
    type(title(), "a".repeat(79));
    expect(screen.queryByText("Ideas can be up to 80 characters.")).toBeNull();
    type(title(), "a".repeat(80));
    expect(screen.getByText("Ideas can be up to 80 characters.")).toBeTruthy();
    type(details(), "a".repeat(1000));
    expect(screen.getByText("Details can be up to 1,000 characters.")).toBeTruthy();
    expect(send().hasAttribute("disabled")).toBe(false);
  });
  it("sends trimmed text, then clears", async () => {
    const onSubmit = vi.fn(async () => {});
    wrap(<IdeaForm onSubmit={onSubmit} />);
    type(title(), " A light mode ");
    type(details(), " Please. ");
    fireEvent.click(send());
    await waitFor(() => expect((title() as HTMLInputElement).value).toBe(""));
    expect((details() as HTMLTextAreaElement).value).toBe("");
    expect(onSubmit).toHaveBeenCalledWith("A light mode", "Please.");
  });
  it("sends null for no details, and keeps the text when it fails", async () => {
    const onSubmit = vi.fn(() => Promise.reject(new Error("no")));
    wrap(<IdeaForm onSubmit={onSubmit} error="You can suggest 3 ideas a day." />);
    type(title(), "A light mode");
    fireEvent.click(send());
    await waitFor(() => expect(send().getAttribute("aria-busy")).not.toBe("true"));
    expect(onSubmit).toHaveBeenCalledWith("A light mode", null);
    expect((title() as HTMLInputElement).value).toBe("A light mode");
    expect(screen.getByRole("alert").textContent).toBe("You can suggest 3 ideas a day.");
  });
});

const full: MoreStatsData = {
  decades: [{ label: "1990s", value: 12 }],
  countries: [{ label: "South Korea", value: 5 }],
  languages: [{ label: "Korean", value: 6 }],
  rewatches: { count: 3, titles: [{ name: "Heat", count: 2 }] },
  years: [
    { year: 2025, films: 1, shows: 1 },
    { year: 2026, films: 10, shows: 4 },
  ],
  vsEveryone: { mine: 3.84, everyone: 3.5, titles: 7 },
  weekdays: [1, 0, 0, 0, 2, 9, 4],
};
const none: MoreStatsData = {
  decades: [],
  countries: [],
  languages: [],
  rewatches: { count: 0, titles: [] },
  years: [],
  vsEveryone: { mine: null, everyone: null, titles: 0 },
  weekdays: [0, 0, 0, 0, 0, 0, 0],
};
const SECTIONS = [
  "Favorite decades",
  "Countries",
  "Languages",
  "Rewatches",
  "Year by year",
  "You vs everyone",
  "Busiest day",
];

describe("MoreStats", () => {
  it("shows the seven sections in order", () => {
    wrap(<MoreStats stats={full} />);
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
      "More stats",
      ...SECTIONS,
    ]);
    const region = within(screen.getByRole("region", { name: "More stats" }));
    for (const text of ["1990s", "South Korea", "Korean", "Heat", "2 times", "3 rewatches"])
      expect(region.getByText(text)).toBeTruthy();
    expect(region.getByText("10 films, 4 shows")).toBeTruthy();
    expect(region.getByText("1 film, 1 show")).toBeTruthy();
    expect(region.getByText("3.84")).toBeTruthy();
    expect(region.getByText("3.50")).toBeTruthy();
    expect(region.getByText("Across 7 titles other people rated too")).toBeTruthy();
    expect(region.getByText("Saturday")).toBeTruthy();
    // Each day's number can be read: nothing above the bars hides them (role="img" would).
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    days.forEach((day, i) => {
      const line = region.getByText(day).parentElement as HTMLElement;
      expect(within(line).getByText(String(full.weekdays[i]))).toBeTruthy();
      expect(line.closest('[role="img"], [aria-hidden="true"]')).toBeNull();
    });
  });
  it("puts the newest year first", () => {
    wrap(<MoreStats stats={full} />);
    expect(screen.getAllByText(/^20\d\d$/).map((n) => n.textContent)).toEqual(["2026", "2025"]);
  });
  it("leaves out the empty sections", () => {
    const keep: [string, Partial<MoreStatsData>][] = [
      ["Favorite decades", { decades: full.decades }],
      ["Countries", { countries: full.countries }],
      ["Languages", { languages: full.languages }],
      ["Rewatches", { rewatches: full.rewatches }],
      ["Year by year", { years: full.years }],
      ["You vs everyone", { vsEveryone: full.vsEveryone }],
      ["Busiest day", { weekdays: full.weekdays }],
    ];
    for (const [title, part] of keep) {
      wrap(<MoreStats stats={{ ...none, ...part }} />);
      expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual([
        "More stats",
        title,
      ]);
      cleanup();
    }
  });
  it("shows nothing at all when every section is empty", () => {
    wrap(<MoreStats stats={none} />);
    expect(screen.queryByText("More stats")).toBeNull();
  });
});

describe("SupporterPerks", () => {
  it("lists the three perks and the promise", () => {
    wrap(<SupporterPerks />);
    expect(
      within(screen.getByRole("list", { name: "What supporters get" })).getAllByRole("listitem"),
    ).toHaveLength(3);
    expect(screen.getByText("A Supporter badge")).toBeTruthy();
    expect(screen.getByText("More stats")).toBeTruthy();
    expect(screen.getByText("Early access")).toBeTruthy();
    expect(screen.getByText("No ads, ever.")).toBeTruthy();
  });
});

describe("ReportSheet", () => {
  it("can report an idea", () => {
    wrap(
      <ReportSheet
        what="idea"
        authorName="Dana"
        reasons={[]}
        crisisLine=""
        onSend={() => {}}
        onMute={() => {}}
        onBlock={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Report this idea" })).toBeTruthy();
  });
});

describe("the Supporter badge beside a name", () => {
  const review = (supporter?: boolean) => (
    <ReviewCard
      author="Dana"
      date="Watched Mar 2"
      rating={4}
      text="Lovely."
      likes={0}
      supporter={supporter}
    />
  );
  const comments = (supporter?: boolean) => (
    <CommentList
      comments={[
        {
          id: 1,
          author: "Dana",
          username: "dana",
          body: "Hi",
          time: "2h",
          canDelete: false,
          supporter,
        },
        { id: 2, author: "Sam", username: "sam", body: "Yo", time: "1h", canDelete: false },
      ]}
      onDelete={() => {}}
    />
  );
  const item = { verb: "logged", user: "Dana", title: "X", time: "2h", href: "/t/9" } as const;
  const feed = (supporter?: boolean) => <FeedItem {...item} supporter={supporter} />;
  const phoneFeed = (supporter?: boolean) => <FeedItemNative {...item} supporter={supporter} />;

  it.each([
    ["a review", review],
    ["a comment", comments],
    ["a feed item", feed],
    ["a feed item on phones", phoneFeed],
  ])("shows on %s only for a supporter", (_where, ui) => {
    wrap(ui(true));
    expect(screen.getAllByText("Supporter")).toHaveLength(1);
    cleanup();
    wrap(ui(false));
    wrap(ui());
    expect(screen.queryByText("Supporter")).toBeNull();
  });
});
