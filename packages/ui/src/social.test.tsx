// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CheckboxRow,
  CountedTextArea,
  CommentComposer,
  CommentList,
  FeedItem,
  FollowButton,
  ListCard,
  ListEntryRow,
  MakePublicSheet,
  NotificationRow,
  ProfileHeader,
  UserRow,
  UIProvider,
} from "./index";

// jsdom has no Web Animations API; the Spinner (a loading Button) calls element.animate.
Element.prototype.animate ??= () => ({ cancel() {}, finish() {} }) as unknown as Animation;

afterEach(cleanup);
const wrap = (ui: React.ReactElement) => render(<UIProvider>{ui}</UIProvider>);

describe("FollowButton", () => {
  it("labels each state", () => {
    const { rerender } = wrap(<FollowButton state="none" onPress={() => {}} />);
    expect(screen.getByLabelText("Follow")).toBeTruthy();
    rerender(
      <UIProvider>
        <FollowButton state="accepted" onPress={() => {}} />
      </UIProvider>,
    );
    expect(screen.getByLabelText("Following")).toBeTruthy();
  });
  it("shows Requested for pending and calls onPress when pressed", () => {
    const onPress = vi.fn();
    wrap(<FollowButton state="pending" onPress={onPress} />);
    fireEvent.click(screen.getByLabelText("Requested"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("ignores presses while loading", () => {
    const onPress = vi.fn();
    wrap(<FollowButton state="none" onPress={onPress} loading />);
    fireEvent.click(screen.getByLabelText("Follow"));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("ProfileHeader", () => {
  const base = {
    name: "Dana Okafor",
    handle: "dana",
    followState: "none" as const,
    onFollow: () => {},
    followers: 1234,
    following: 56,
    onOpenFollowers: () => {},
    onOpenFollowing: () => {},
  };
  it("formats counts with thousands separators", () => {
    wrap(<ProfileHeader {...base} />);
    expect(screen.getByText("1,234")).toBeTruthy();
    expect(screen.getByLabelText("1,234 followers")).toBeTruthy();
  });
  it("opens the followers and following lists", () => {
    const onOpenFollowers = vi.fn();
    const onOpenFollowing = vi.fn();
    wrap(
      <ProfileHeader
        {...base}
        onOpenFollowers={onOpenFollowers}
        onOpenFollowing={onOpenFollowing}
      />,
    );
    fireEvent.click(screen.getByLabelText("1,234 followers"));
    fireEvent.click(screen.getByLabelText("56 following"));
    expect(onOpenFollowers).toHaveBeenCalled();
    expect(onOpenFollowing).toHaveBeenCalled();
  });
  it("shows the lock only for private accounts", () => {
    const { rerender } = wrap(<ProfileHeader {...base} />);
    expect(screen.queryByLabelText("Private account")).toBeNull();
    rerender(
      <UIProvider>
        <ProfileHeader {...base} isPrivate />
      </UIProvider>,
    );
    expect(screen.getByLabelText("Private account")).toBeTruthy();
  });
  it("hides the counts when asked (a private profile you can't see)", () => {
    wrap(<ProfileHeader {...base} hideCounts />);
    expect(screen.queryByLabelText("1,234 followers")).toBeNull();
    expect(screen.queryByText("Followers")).toBeNull();
    expect(screen.getByLabelText("Follow")).toBeTruthy();
  });
  it("has no follow button on your own profile", () => {
    wrap(<ProfileHeader {...base} isSelf />);
    expect(screen.queryByLabelText("Follow")).toBeNull();
  });
});

describe("ListCard", () => {
  it("says 1 title and 12 titles", () => {
    const { rerender } = wrap(<ListCard title="Train films" count={1} posters={[]} />);
    expect(screen.getByText(/1 title$/)).toBeTruthy();
    rerender(
      <UIProvider>
        <ListCard title="Train films" count={12} posters={[]} />
      </UIProvider>,
    );
    expect(screen.getByText(/12 titles$/)).toBeTruthy();
  });
  it("draws up to 4 posters, with placeholders for null, and survives none", () => {
    const { container, rerender } = wrap(
      <ListCard
        title="T"
        by="by Leo"
        count={9}
        posters={["a.jpg", null, "b.jpg", null, "c.jpg"]}
      />,
    );
    expect(container.querySelectorAll('[data-testid="list-card-poster"]').length).toBe(4);
    expect(container.querySelectorAll("img").length).toBe(2);
    expect(screen.getByText("by Leo · 9 titles")).toBeTruthy();
    rerender(
      <UIProvider>
        <ListCard title="T" count={0} posters={[]} />
      </UIProvider>,
    );
    expect(container.querySelectorAll('[data-testid="list-card-poster"]').length).toBe(0);
  });
  it("is a button when it has onPress", () => {
    const onPress = vi.fn();
    wrap(<ListCard title="Train films" count={2} posters={[]} onPress={onPress} />);
    fireEvent.click(screen.getByLabelText("Train films, 2 titles"));
    expect(onPress).toHaveBeenCalled();
  });
});

describe("CommentComposer", () => {
  const post = () => screen.getByLabelText("Post") as HTMLButtonElement;
  const field = () => screen.getByLabelText("Write a comment") as HTMLTextAreaElement;
  const type = (v: string) => fireEvent.change(field(), { target: { value: v } });
  it("disables Post when empty or over 1,000 characters", () => {
    wrap(<CommentComposer onSubmit={async () => {}} />);
    expect(post().disabled).toBe(true);
    type("   ");
    expect(post().disabled).toBe(true);
    type("a".repeat(1001));
    expect(post().disabled).toBe(true);
    expect(screen.getByText("1001/1000")).toBeTruthy();
    type("a".repeat(1000));
    expect(post().disabled).toBe(false);
  });
  it("submits the trimmed body and clears the field", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    wrap(<CommentComposer onSubmit={onSubmit} />);
    type("  nice one  ");
    await act(async () => {
      fireEvent.click(post());
    });
    expect(onSubmit).toHaveBeenCalledWith("nice one");
    expect(field().value).toBe("");
  });
  it("keeps the text when submitting fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("nope"));
    wrap(<CommentComposer onSubmit={onSubmit} />);
    type("hello");
    await act(async () => {
      fireEvent.click(post());
    });
    expect(field().value).toBe("hello");
  });
});

describe("MakePublicSheet", () => {
  it("asks first, with Make public and Cancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    wrap(<MakePublicSheet open onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByRole("dialog", { name: "Make your account public?" })).toBeTruthy();
    expect(
      screen.getByText(
        "Anyone will be able to see your activity, and people waiting to follow you will be approved.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Make public" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("CommentList", () => {
  const comments = [
    {
      id: 1,
      author: "Dana",
      body: "Agree with @alice, and @bo_b2 too. mail@alice.com",
      time: "2h",
      canDelete: false,
    },
    { id: 2, author: "Sam", body: "Mine", time: "1d", canDelete: true },
  ];
  it("links @mentions to /u/{name} but not email addresses", () => {
    const { container } = wrap(<CommentList comments={comments} onDelete={() => {}} />);
    expect(container.querySelector('a[href="/u/alice"]')?.textContent).toBe("@alice");
    expect(container.querySelector('a[href="/u/bo_b2"]')).toBeTruthy();
    expect(container.querySelectorAll("a").length).toBe(2);
  });
  it("links the author to their profile, with @username next to a display name", () => {
    const { container } = wrap(
      <CommentList
        comments={[
          { id: 1, author: "Dana", username: "dana_1", body: "Hi", time: "2h", canDelete: false },
          { id: 2, author: "@sam", username: "sam", body: "Yo", time: "1d", canDelete: false },
        ]}
        onDelete={() => {}}
      />,
    );
    const dana = screen.getByRole("link", { name: "Dana, @dana_1" });
    expect(dana.getAttribute("href")).toBe("/u/dana_1");
    expect(within(dana).getByText("@dana_1")).toBeTruthy();
    expect(parseInt(getComputedStyle(dana).minHeight)).toBeGreaterThanOrEqual(44);
    const sam = screen.getByRole("link", { name: "@sam" });
    expect(sam.getAttribute("href")).toBe("/u/sam");
    expect(sam.textContent).toBe("@sam");
    expect(container.querySelectorAll("a").length).toBe(2);
  });
  it("calls onUserPress for an author and a mention", () => {
    const onUserPress = vi.fn();
    wrap(
      <CommentList
        comments={[
          {
            id: 1,
            author: "Dana",
            username: "dana",
            body: "Hi @bob",
            time: "2h",
            canDelete: false,
          },
        ]}
        onDelete={() => {}}
        onUserPress={onUserPress}
      />,
    );
    fireEvent.click(screen.getByRole("link", { name: "Dana, @dana" }));
    fireEvent.click(screen.getByRole("link", { name: "@bob" }));
    expect(onUserPress.mock.calls).toEqual([["dana"], ["bob"]]);
  });
  it("shows Delete only when canDelete, and calls onDelete with the id", () => {
    const onDelete = vi.fn();
    wrap(<CommentList comments={comments} onDelete={onDelete} />);
    expect(screen.getAllByLabelText(/^Delete comment/).length).toBe(1);
    fireEvent.click(screen.getByLabelText("Delete comment by Sam"));
    expect(onDelete).toHaveBeenCalledWith(2);
  });
});

describe("FeedItem", () => {
  it("reads the verb line for each kind", () => {
    const { rerender, container } = wrap(
      <FeedItem verb="ranked" user="Sam" title="Harbor Lights" time="1d" href="/t/1" />,
    );
    expect(container.textContent).toContain("ranked their Top 5 for");
    for (const [verb, text] of [
      ["logged", "logged"],
      ["reviewed", "reviewed"],
      ["listed", "made a list:"],
    ] as const) {
      rerender(
        <UIProvider>
          <FeedItem verb={verb} user="Sam" title="X" time="1d" href="/t/1" />
        </UIProvider>,
      );
      expect(container.textContent).toContain(text);
    }
  });
  it("links the friend to their profile", () => {
    const { container } = wrap(
      <FeedItem verb="logged" user="Dana" userHref="/u/dana" title="X" time="2h" href="/t/9" />,
    );
    expect(container.querySelector('a[href="/u/dana"]')?.textContent).toBe("Dana");
    expect(container.textContent).toContain("Dana logged X");
  });
  it("links the title and shows the time and children", () => {
    const { container } = wrap(
      <FeedItem verb="logged" user="Dana" title="Long Film" rating={4.5} time="2h" href="/t/9">
        <span>extra</span>
      </FeedItem>,
    );
    expect(container.querySelector('a[href="/t/9"]')?.textContent).toBe("Long Film");
    expect(screen.getByText("extra")).toBeTruthy();
    expect(container.textContent).toContain("2h");
  });
});

describe("FeedItem on phones", () => {
  const os = Platform.OS;
  beforeEach(() => {
    (Platform as { OS: string }).OS = "android";
  });
  afterEach(() => {
    (Platform as { OS: string }).OS = os;
  });

  it("opens the friend's profile from the avatar, beside the headline rather than in it", () => {
    const onTitlePress = vi.fn();
    const onUserPress = vi.fn();
    wrap(
      <FeedItem
        verb="logged"
        user="Sam"
        title="Cozy"
        time="1d"
        href="/x"
        onTitlePress={onTitlePress}
        onUserPress={onUserPress}
      />,
    );
    const avatar = screen.getByRole("link", { name: "Sam's profile" });
    const headline = screen.getByRole("link", { name: "Sam logged Cozy, 1d" });
    expect(headline.contains(avatar) || avatar.contains(headline)).toBe(false);
    expect(parseInt(getComputedStyle(avatar).width)).toBeGreaterThanOrEqual(44);
    expect(parseInt(getComputedStyle(avatar).minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(avatar);
    expect(onUserPress).toHaveBeenCalledTimes(1);
    expect(onTitlePress).not.toHaveBeenCalled();
  });

  it.each([
    ["logged", "Sam logged Cozy, 1d"],
    ["reviewed", "Sam reviewed Cozy, 1d"],
    ["ranked", "Sam ranked their Top 5 for Cozy, 1d"],
    ["listed", "Sam made a list: Cozy, 1d"],
  ] as const)("makes a %s headline one big link, with or without a poster", (verb, label) => {
    const onTitlePress = vi.fn();
    wrap(
      <FeedItem
        verb={verb}
        user="Sam"
        title="Cozy"
        time="1d"
        href="/x"
        onTitlePress={onTitlePress}
      />,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("aria-label")).toBe(label);
    expect(parseInt(getComputedStyle(link).minHeight)).toBeGreaterThanOrEqual(44);
    fireEvent.click(link);
    expect(onTitlePress).toHaveBeenCalledTimes(1);
  });

  it("says the rating, holds the poster, and keeps what's underneath separate", () => {
    const onTitlePress = vi.fn();
    const onShow = vi.fn();
    wrap(
      <FeedItem
        verb="reviewed"
        user="Sam"
        title="Cozy"
        rating={4.5}
        time="1d"
        href="/x"
        onTitlePress={onTitlePress}
        poster={<span>poster</span>}
      >
        <button onClick={onShow}>Show</button>
      </FeedItem>,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("aria-label")).toBe("Sam reviewed Cozy, rated 4.5 out of 5, 1d");
    expect(within(link).getByText("poster")).toBeTruthy();
    expect(within(link).queryByRole("button")).toBeNull();
    expect(within(link).queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByText("Show"));
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(onTitlePress).not.toHaveBeenCalled();
  });
});

describe("NotificationRow", () => {
  it("marks unread and calls onPress", () => {
    const onPress = vi.fn();
    wrap(<NotificationRow text="Dana followed you" time="3m" unread onPress={onPress} />);
    fireEvent.click(screen.getByLabelText("Unread: Dana followed you, 3m"));
    expect(onPress).toHaveBeenCalled();
  });
  it("has no unread mark when read", () => {
    wrap(<NotificationRow text="Dana followed you" time="3m" unread={false} onPress={() => {}} />);
    expect(screen.getByLabelText("Dana followed you, 3m")).toBeTruthy();
  });
});

describe("NotificationRow as a link", () => {
  it("is a real link whose spoken name has the time", () => {
    wrap(<NotificationRow text="Dana followed you" time="3m" unread href="/u/dana" />);
    const link = screen.getByRole("link", { name: "Unread: Dana followed you, 3m" });
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/u/dana");
    expect(link.textContent).toContain("3m");
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("leaves the time out of the spoken name until it is known", () => {
    wrap(<NotificationRow text="Dana followed you" time="" unread={false} href="/u/dana" />);
    expect(screen.getByRole("link").getAttribute("aria-label")).toBe("Dana followed you");
  });
});

describe("ListEntryRow", () => {
  const entry = { title: "Harbor Lights", kind: "film" as const, note: "Rewatch yearly", rank: 2 };
  it("is read-only when not editable", () => {
    wrap(<ListEntryRow {...entry} editable={false} />);
    expect(screen.queryByLabelText("Remove Harbor Lights")).toBeNull();
    expect(screen.getByText("Rewatch yearly")).toBeTruthy();
  });
  it("links the title and says who added it", () => {
    wrap(<ListEntryRow {...entry} editable={false} href="/movie/1-harbor-lights" addedBy="bea" />);
    expect(screen.getByRole("link", { name: "Harbor Lights" }).getAttribute("href")).toBe(
      "/movie/1-harbor-lights",
    );
    expect(screen.getByText("added by @bea")).toBeTruthy();
  });
  it("ignores the move buttons while a move is saving", () => {
    const up = vi.fn();
    const down = vi.fn();
    wrap(<ListEntryRow {...entry} editable moveDisabled onMoveUp={up} onMoveDown={down} />);
    const button = screen.getByLabelText("Move Harbor Lights up");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    fireEvent.click(screen.getByLabelText("Move Harbor Lights down"));
    expect(up).not.toHaveBeenCalled();
    expect(down).not.toHaveBeenCalled();
  });
  it("offers move, remove and edit note when editable", () => {
    const f = { up: vi.fn(), down: vi.fn(), rm: vi.fn(), note: vi.fn() };
    const { container } = wrap(
      <ListEntryRow
        {...entry}
        editable
        onMoveUp={f.up}
        onMoveDown={f.down}
        onRemove={f.rm}
        onEditNote={f.note}
      />,
    );
    fireEvent.click(screen.getByLabelText("Move Harbor Lights up"));
    fireEvent.click(screen.getByLabelText("Move Harbor Lights down"));
    fireEvent.click(screen.getByLabelText("Remove Harbor Lights"));
    fireEvent.click(screen.getByLabelText("Edit note for Harbor Lights"));
    expect(f.up).toHaveBeenCalled();
    expect(f.down).toHaveBeenCalled();
    expect(f.rm).toHaveBeenCalled();
    expect(f.note).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="list-entry-drag-handle"]')).toBeNull();
  });
  it("omits move buttons that have no handler (first and last rows)", () => {
    wrap(<ListEntryRow {...entry} editable onRemove={() => {}} />);
    expect(screen.queryByLabelText("Move Harbor Lights up")).toBeNull();
  });
});

describe("ListEntryRow on phones", () => {
  const os = Platform.OS;
  beforeEach(() => {
    (Platform as { OS: string }).OS = "android";
  });
  afterEach(() => {
    (Platform as { OS: string }).OS = os;
  });
  const entry = { title: "Harbor Lights", kind: "tv" as const, note: "Rewatch yearly" };
  const controls = {
    editable: true,
    onMoveUp: () => {},
    onMoveDown: () => {},
    onRemove: () => {},
    onEditNote: () => {},
    onDragEnd: () => {},
  };

  it("opens the title from the poster or the title, in one target of at least 44pt", () => {
    const onPressTitle = vi.fn();
    wrap(<ListEntryRow {...entry} editable={false} href="/tv/1-x" onPressTitle={onPressTitle} />);
    const target = screen.getByRole("link", { name: "Harbor Lights" });
    expect(parseInt(getComputedStyle(target).minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(within(target).getByText("H"));
    expect(onPressTitle).toHaveBeenCalledTimes(1);
  });

  it("puts every control on its own line, apart from the title and note", () => {
    wrap(<ListEntryRow {...entry} {...controls} onPressTitle={() => {}} />);
    const line = screen.getByTestId("list-entry-controls");
    for (const label of [
      "Move Harbor Lights up",
      "Move Harbor Lights down",
      "Remove Harbor Lights",
      "Edit note for Harbor Lights",
    ]) {
      expect(within(line).getByLabelText(label)).toBeTruthy();
    }
    expect(within(line).queryByText("Harbor Lights")).toBeNull();
    expect(within(line).queryByText("Rewatch yearly")).toBeNull();
    expect(screen.getByTestId("list-entry-drag-handle")).toBeTruthy();
  });

  it("has no control line when you can't edit", () => {
    wrap(<ListEntryRow {...entry} editable={false} />);
    expect(screen.queryByTestId("list-entry-controls")).toBeNull();
  });

  it("makes longer ranks smaller, on one line, and leaves single digits alone", () => {
    const sizes = [5, 10, 500].map((rank) => {
      const { unmount } = wrap(<ListEntryRow {...entry} rank={rank} editable={false} />);
      const style = getComputedStyle(screen.getByLabelText(`Number ${rank}`));
      const result = {
        size: parseFloat(style.fontSize),
        width: style.width,
        wrap: style.whiteSpace,
      };
      unmount();
      return result;
    });
    expect(sizes[0]).toMatchObject({ size: 40, width: "31px" });
    expect(sizes[1]!.size).toBeLessThan(40);
    expect(sizes[2]!.size).toBeLessThan(sizes[1]!.size);
    expect(sizes[1]!.wrap).toBe("nowrap");
    expect(sizes[2]!.wrap).toBe("nowrap");
  });
});

describe("UserRow", () => {
  it("shows the display name with @username muted, linked to href", () => {
    const { container } = wrap(<UserRow username="alice" displayName="Alice" href="/u/alice" />);
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("@alice")).toBeTruthy();
    const link = screen.getByLabelText("Alice, @alice");
    expect(link.getAttribute("href")).toBe("/u/alice");
    expect(container.querySelectorAll("a").length).toBe(1);
  });
  it("shows @alice once, as the name, when there is no display name", () => {
    wrap(<UserRow username="alice" displayName={null} href="/u/alice" />);
    expect(screen.getAllByText("@alice").length).toBe(1);
    expect(screen.getByLabelText("@alice, @alice")).toBeTruthy();
  });
  it("keeps trailing buttons outside the link so pressing them does not navigate", () => {
    const onPress = vi.fn();
    const { container } = wrap(
      <UserRow
        username="alice"
        href="/u/alice"
        trailing={<FollowButton state="none" onPress={onPress} />}
      />,
    );
    const button = screen.getByLabelText("Follow");
    expect(container.querySelector("a")?.contains(button)).toBe(false);
    fireEvent.click(button);
    expect(onPress).toHaveBeenCalled();
  });
});

describe("CheckboxRow", () => {
  it("reports the new state when pressed, unless disabled", () => {
    const onChange = vi.fn();
    const { unmount } = wrap(
      <CheckboxRow label="Train Movies" checked={false} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Train Movies" }));
    expect(onChange).toHaveBeenCalledWith(true);
    unmount();
    onChange.mockClear();
    wrap(<CheckboxRow label="Train Movies" checked disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Train Movies" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("CountedTextArea", () => {
  it("counts, and says why it stopped only when full", () => {
    const props = { label: "Note", onChange: () => {}, maxLength: 5, limitCopy: "Five at most." };
    const { unmount } = wrap(<CountedTextArea {...props} value="abc" />);
    expect(screen.getByText("3/5")).toBeTruthy();
    expect(screen.queryByText("Five at most.")).toBeNull();
    unmount();
    wrap(<CountedTextArea {...props} value="abcde" />);
    expect(screen.getByText("Five at most.")).toBeTruthy();
  });
});
