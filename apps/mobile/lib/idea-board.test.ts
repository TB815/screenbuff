import { IDEAS_PAGE_SIZE, type Idea, type IdeaTab } from "@screenbuff/db";
import { describe, expect, it, vi } from "vitest";
import { ideaBoardStore, ideaVotes } from "./idea-board";

const idea = (id: number, over: Partial<Idea> = {}): Idea => ({
  id,
  title: `Idea ${id}`,
  body: null,
  status: "under_review",
  votes: 4,
  voted: false,
  authorUsername: "dana",
  authorSupporter: false,
  createdAt: "2026-12-18T00:00:00Z",
  isTeam: false,
  hidden: false,
  ...over,
});
const page = (from: number) => Array.from({ length: IDEAS_PAGE_SIZE }, (_, i) => idea(from + i));

/** A promise settled by hand, to put answers in any order. */
function later<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const settle = () => new Promise((r) => setTimeout(r));

/** A board whose lists and votes are answered by hand, in the order they were asked for. */
function setup() {
  const lists: (ReturnType<typeof later<Idea[]>> & { tab: IdeaTab; page: number })[] = [];
  const saves: ReturnType<typeof later<number>>[] = [];
  const votes = ideaVotes(() => {
    const save = later<number>();
    saves.push(save);
    return save.promise;
  });
  const board = ideaBoardStore((tab, p) => {
    const list = { ...later<Idea[]>(), tab, page: p };
    lists.push(list);
    return list.promise;
  }, votes);
  board.connect();
  const shown = () => board.get().ideas?.map((i) => [i.id, i.voted, i.votes]);
  return { board, votes, lists, saves, shown };
}

describe("the ideas board", () => {
  it("loads a tab, then more of it", async () => {
    const { board, lists } = setup();
    board.focus();
    expect(board.get()).toMatchObject({ tab: "top", ideas: null, loading: true });
    lists[0]!.resolve(page(1));
    await settle();
    expect(board.get()).toMatchObject({ loading: false, hasMore: true });
    board.more();
    expect(lists[1]).toMatchObject({ tab: "top", page: 1 });
    lists[1]!.resolve([idea(IDEAS_PAGE_SIZE), idea(99)]);
    await settle();
    expect(board.get().ideas).toHaveLength(IDEAS_PAGE_SIZE + 1);
    expect(board.get().hasMore).toBe(false);
  });

  it("drops a slow answer for a tab you've left", async () => {
    const { board, lists } = setup();
    board.open("top");
    board.open("new");
    lists[1]!.resolve([idea(2)]);
    await settle();
    lists[0]!.resolve([idea(1)]);
    await settle();
    expect(board.get()).toMatchObject({ tab: "new", ideas: [{ id: 2 }], loading: false });
  });

  it("says when it couldn't load, and tries again", async () => {
    const { board, lists } = setup();
    board.focus();
    lists[0]!.reject(new Error("offline"));
    await settle();
    expect(board.get()).toMatchObject({ ideas: null, failed: true, loading: false });
    board.focus();
    expect(board.get()).toMatchObject({ failed: false, loading: true });
    lists[1]!.resolve([]);
    await settle();
    expect(board.get()).toMatchObject({ ideas: [], failed: false });
  });

  it("coming back refreshes every page in place", async () => {
    const { board, lists } = setup();
    board.focus();
    lists[0]!.resolve(page(1));
    await settle();
    board.more();
    lists[1]!.resolve([idea(50)]);
    await settle();
    board.focus();
    // Still showing what was there.
    expect(board.get()).toMatchObject({ loading: false, page: 1 });
    expect(board.get().ideas).toHaveLength(IDEAS_PAGE_SIZE + 1);
    lists[2]!.resolve(page(1));
    lists[3]!.resolve([idea(50, { votes: 9 })]);
    await settle();
    expect(board.get()).toMatchObject({ page: 1, hasMore: false });
    expect(board.get().ideas?.at(-1)).toMatchObject({ id: 50, votes: 9 });
  });

  it("a refresh that fails keeps what is showing", async () => {
    const { board, lists, shown } = setup();
    board.focus();
    lists[0]!.resolve([idea(1)]);
    await settle();
    board.focus();
    lists[1]!.reject(new Error("offline"));
    await settle();
    expect(shown()).toEqual([[1, false, 4]]);
    expect(board.get().failed).toBe(false);
  });

  it("a list asked for before a vote can't undo it", async () => {
    const { board, votes, lists, saves, shown } = setup();
    board.focus();
    lists[0]!.resolve([idea(1), idea(2)]);
    await settle();
    board.focus(); // asks again, before the vote
    const cast = votes.cast(idea(1));
    expect(shown()![0]).toEqual([1, true, 5]);
    expect(board.get().voting.has(1)).toBe(true);
    saves[0]!.resolve(7);
    await cast;
    expect(shown()![0]).toEqual([1, true, 7]);
    expect(board.get().voting.has(1)).toBe(false);
    lists[1]!.resolve([idea(1), idea(2, { votes: 8 })]);
    await settle();
    expect(shown()).toEqual([
      [1, true, 7],
      [2, false, 8],
    ]);
  });
});

describe("ideaVotes", () => {
  it("tells every screen about a vote, and puts it back when saving fails", async () => {
    const save = vi.fn(() => Promise.reject(new Error("offline")));
    const votes = ideaVotes(save);
    const heard = vi.fn();
    const stop = votes.subscribe(heard);
    await expect(votes.cast(idea(1))).rejects.toThrow("offline");
    expect(heard.mock.calls).toEqual([
      [1, { voted: true, votes: 5 }, true],
      [1, { voted: false, votes: 4 }, false],
    ]);
    stop();
    await expect(votes.cast(idea(1))).rejects.toThrow("offline");
    expect(heard).toHaveBeenCalledTimes(2);
  });
  it("saves one vote at a time on an idea", async () => {
    const pending = later<number>();
    const save = vi.fn(() => pending.promise);
    const votes = ideaVotes(save);
    const first = votes.cast(idea(1));
    expect(await votes.cast(idea(1, { voted: true, votes: 5 }))).toBeNull();
    pending.resolve(5);
    expect(await first).toEqual({ voted: true, votes: 5 });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(1, true);
  });
});
