import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  canReportIdea,
  findIdea,
  getIdea,
  IDEA_STATUSES,
  IDEA_TABS,
  ideaAuthorLabel,
  ideaBoard,
  IdeaError,
  ideaErrorCopy,
  ideaHasSupporterBadge,
  ideaHeldNotes,
  IDEAS_PAGE_SIZE,
  ideaStatusLabel,
  ideaTabFrom,
  ideaVoteLog,
  listIdeas,
  mergeIdea,
  parseIdeaParam,
  removeIdea,
  restoreIdea,
  setIdeaStatus,
  suggestIdea,
  toggledIdeaVote,
  voteIdea,
  withIdeaPage,
  withIdeaVote,
  type Idea,
} from "./ideas";
import { CRISIS_LINE_COPY } from "./safety";

describe("ideaHeldNotes", () => {
  it("says an idea was removed, with the 988 line only if its author may be at risk", () => {
    const notes = (needsSupport: boolean) =>
      ideaHeldNotes({ held: { state: "removed", text: null, needsSupport } });
    const removed = "This idea was removed, so only you can see it.";
    expect(notes(false)).toEqual({ lines: [removed], hidden: true });
    expect(notes(true)).toEqual({ lines: [removed, CRISIS_LINE_COPY], hidden: true });
  });
});

const row = {
  id: 7,
  title: "A light mode",
  body: null,
  status: "in_progress",
  votes: 17,
  voted: true,
  author_username: "movie_fan",
  author_supporter: true,
  created_at: "2026-12-18T00:00:00Z",
  is_team: false,
};
const idea = {
  id: 7,
  title: "A light mode",
  body: null,
  status: "in_progress",
  votes: 17,
  voted: true,
  authorUsername: "movie_fan",
  authorSupporter: true,
  createdAt: "2026-12-18T00:00:00Z",
  isTeam: false,
  hidden: false,
};

function stub(data: unknown, error: { message: string; code?: string } | null = null) {
  const rpc = vi.fn(async () => ({ data, error }));
  return { rpc, client: { rpc } as unknown as ScreenbuffClient };
}

describe("labels", () => {
  it("names the tabs in order", () => {
    expect(IDEA_TABS).toEqual([
      { id: "top", label: "Top" },
      { id: "new", label: "New" },
      { id: "planned", label: "Planned" },
      { id: "shipped", label: "Shipped" },
    ]);
  });
  it("names every status", () => {
    expect(IDEA_STATUSES).toEqual([
      { id: "under_review", label: "Under review" },
      { id: "planned", label: "Planned" },
      { id: "in_progress", label: "In progress" },
      { id: "shipped", label: "Shipped" },
      { id: "declined", label: "Declined" },
    ]);
    expect(ideaStatusLabel("in_progress")).toBe("In progress");
  });
  it("names the author: the team, a former member, or @username", () => {
    expect(ideaAuthorLabel({ isTeam: true, authorUsername: null })).toBe("Screenbuff");
    expect(ideaAuthorLabel({ isTeam: false, authorUsername: null })).toBe("A former member");
    expect(ideaAuthorLabel({ isTeam: false, authorUsername: "movie_fan" })).toBe("@movie_fan");
  });
  it("badges only a real author who is a supporter", () => {
    const badge = (isTeam: boolean, authorUsername: string | null, authorSupporter: boolean) =>
      ideaHasSupporterBadge({ isTeam, authorUsername, authorSupporter });
    expect(badge(false, "movie_fan", true)).toBe(true);
    expect(badge(false, "movie_fan", false)).toBe(false);
    expect(badge(false, null, true)).toBe(false);
    expect(badge(true, "tylerb", true)).toBe(false);
  });
});

describe("reading the board", () => {
  it("lists one page of a tab", async () => {
    const { rpc, client } = stub([row]);
    expect(await listIdeas(client, "planned", 2)).toEqual([idea]);
    expect(rpc).toHaveBeenCalledWith("list_ideas", {
      p_tab: "planned",
      p_limit: IDEAS_PAGE_SIZE,
      p_offset: 2 * IDEAS_PAGE_SIZE,
    });
  });
  it("knows when your own idea is hidden from others", async () => {
    const [mine] = await listIdeas(stub([{ ...row, held: true }]).client, "new");
    expect(mine?.hidden).toBe(true);
    expect((await listIdeas(stub([{ ...row, held: null }]).client, "new"))[0]?.hidden).toBe(false);
  });
  it("gets one idea, a merged idea's new id, or null", async () => {
    const { rpc, client } = stub(row);
    expect(await getIdea(client, 7)).toEqual({ kind: "idea", idea });
    expect(rpc).toHaveBeenCalledWith("get_idea", { p_id: 7 });
    expect(await getIdea(stub({ merged_into: 3 }).client, 7)).toEqual({
      kind: "merged",
      mergedInto: 3,
    });
    expect(await getIdea(stub(null).client, 7)).toBeNull();
  });
  it("throws database errors", async () => {
    const error = { message: "boom" };
    await expect(listIdeas(stub(null, error).client, "top")).rejects.toBe(error);
    await expect(getIdea(stub(null, error).client, 1)).rejects.toBe(error);
  });
});

describe("suggesting", () => {
  it("sends trimmed text and returns the id", async () => {
    const { rpc, client } = stub(12);
    expect(await suggestIdea(client, "  A light mode ", "  ")).toBe(12);
    expect(rpc).toHaveBeenCalledWith("suggest_idea", { p_title: "A light mode", p_body: null });
    await suggestIdea(client, "A light mode", " Please. ");
    expect(rpc).toHaveBeenLastCalledWith("suggest_idea", {
      p_title: "A light mode",
      p_body: "Please.",
    });
  });
  it.each([
    ["idea_title_length", "Ideas can be up to 80 characters."],
    ["idea_body_length", "Details can be up to 1,000 characters."],
    ["daily_limit_reached", "You can suggest 3 ideas a day."],
    ["links_not_allowed_yet", "Links unlock after you've been here a few days."],
    ["account_limited", "Your account is limited right now, so you can't post this."],
    ["account_suspended", "Your account is suspended, so you can't do this right now."],
  ])("explains %s", async (message, copy) => {
    const error = await suggestIdea(stub(null, { message }).client, "x", null).catch((e) => e);
    expect(error).toBeInstanceOf(IdeaError);
    expect(error.reason).toBe(message);
    expect(ideaErrorCopy(error)).toBe(copy);
  });
  it("rethrows anything else, with the fallback copy", async () => {
    const error = { message: "boom" };
    await expect(suggestIdea(stub(null, error).client, "x", null)).rejects.toBe(error);
    expect(ideaErrorCopy(error)).toBe("Something went wrong. Try again.");
    expect(ideaErrorCopy(error, "Nope.")).toBe("Nope.");
  });
});

describe("voting", () => {
  it("returns the new count", async () => {
    const { rpc, client } = stub(0);
    expect(await voteIdea(client, 7, false)).toBe(0);
    expect(rpc).toHaveBeenCalledWith("vote_idea", { p_idea: 7, p_on: false });
  });
  it("says when the idea is gone", async () => {
    const error = await voteIdea(stub(null, { message: "idea_not_found" }).client, 7, true).catch(
      (e) => e,
    );
    expect(error.reason).toBe("idea_not_found");
    expect(ideaErrorCopy(error)).toBe("This idea isn't here anymore.");
  });
});

describe("staff tools", () => {
  it("call their functions", async () => {
    const { rpc, client } = stub(null);
    await setIdeaStatus(client, 1, "shipped");
    await mergeIdea(client, 1, 2);
    await removeIdea(client, 1);
    await restoreIdea(client, 1);
    expect(rpc.mock.calls).toEqual([
      ["staff_set_idea_status", { p_id: 1, p_status: "shipped" }],
      ["staff_merge_idea", { p_from: 1, p_into: 2 }],
      ["staff_remove_idea", { p_id: 1 }],
      ["staff_restore_idea", { p_id: 1 }],
    ]);
  });
  it.each(["not_staff", "idea_not_found", "invalid_merge", "invalid_status"])(
    "recognises %s",
    async (message) => {
      const { client } = stub(null, { message });
      for (const job of [
        setIdeaStatus(client, 1, "planned"),
        mergeIdea(client, 1, 2),
        removeIdea(client, 1),
        restoreIdea(client, 1),
      ]) {
        await expect(job).rejects.toMatchObject({ name: "IdeaError", reason: message });
      }
    },
  );
});

describe("parseIdeaParam", () => {
  it("takes a plain number only", () => {
    expect(parseIdeaParam("12")).toBe(12);
    for (const bad of ["0", "-1", "1.5", "12-a-light-mode", "", "abc", "1e3", "9".repeat(20)])
      expect(parseIdeaParam(bad)).toBeNull();
  });
});

describe("ideaVoteLog", () => {
  const listed = { id: 7, voted: false, votes: 4 };

  it("keeps a vote that finished after the list was asked for", () => {
    const log = ideaVoteLog();
    const asked = log.mark();
    log.start(7, { voted: true, votes: 5 });
    log.finish(7, { voted: true, votes: 6 });
    expect(log.apply([listed], asked)).toEqual([{ id: 7, voted: true, votes: 6 }]);
  });
  it("keeps showing a vote that is still being saved", () => {
    const log = ideaVoteLog();
    log.start(7, { voted: true, votes: 5 });
    expect(log.apply([listed], log.mark())).toEqual([{ id: 7, voted: true, votes: 5 }]);
  });
  it("believes a list asked for after the vote was saved", () => {
    const log = ideaVoteLog();
    log.start(7, { voted: true, votes: 5 });
    log.finish(7, { voted: true, votes: 5 });
    const fresh = { id: 7, voted: true, votes: 9 };
    expect(log.apply([fresh], log.mark())).toEqual([fresh]);
  });
  it("allows one vote at a time on an idea, and leaves other ideas alone", () => {
    const log = ideaVoteLog();
    expect(log.start(7, { voted: true, votes: 5 })).toBe(true);
    expect(log.start(7, { voted: false, votes: 4 })).toBe(false);
    expect(log.start(8, { voted: true, votes: 1 })).toBe(true);
    log.finish(7, listed);
    expect(log.start(7, { voted: true, votes: 5 })).toBe(true);
  });
});

describe("ideaTabFrom", () => {
  it("is Top when the address names no tab, or one we don't have", () => {
    expect(ideaTabFrom("new")).toBe("new");
    for (const other of [undefined, null, "", "nope", ["new"]])
      expect(ideaTabFrom(other)).toBe("top");
  });
});

describe("findIdea", () => {
  const client = (answers: Record<number, unknown>) => {
    const rpc = vi.fn(async (_name: string, { p_id }: { p_id: number }) => ({
      data: answers[p_id] ?? null,
      error: null,
    }));
    return { rpc, client: { rpc } as unknown as ScreenbuffClient };
  };
  it("gives the idea, or the one it was merged into", async () => {
    const { client: c } = client({ 7: row, 3: { merged_into: 2 }, 2: { merged_into: 7 } });
    expect(await findIdea(c, 7)).toEqual(idea);
    expect(await findIdea(c, 3)).toEqual(idea);
  });
  it("gives null for a missing idea, and for one merged into a missing idea", async () => {
    const { client: c } = client({ 3: { merged_into: 9 } });
    expect(await findIdea(c, 1)).toBeNull();
    expect(await findIdea(c, 3)).toBeNull();
  });
  it("gives up on ideas merged in a circle", async () => {
    const { client: c, rpc } = client({ 1: { merged_into: 2 }, 2: { merged_into: 1 } });
    expect(await findIdea(c, 1)).toBeNull();
    expect(rpc.mock.calls.length).toBeLessThan(10);
  });
});

describe("canReportIdea", () => {
  const by = (over: Partial<Idea>) => ({ ...(idea as Idea), ...over });
  it("needs someone else's name on it, and someone signed in", () => {
    expect(canReportIdea(by({}), "dana")).toBe(true);
    expect(canReportIdea(by({}), null)).toBe(false);
    expect(canReportIdea(by({}), "movie_fan")).toBe(false);
    expect(canReportIdea(by({ isTeam: true }), "dana")).toBe(false);
    expect(canReportIdea(by({ authorUsername: null }), "dana")).toBe(false);
  });
});

describe("a tab of the board", () => {
  const some = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...(idea as Idea), id: from + i }));

  it("grows a page at a time, skipping ideas that moved between pages", () => {
    const first = ideaBoard("top", some(1, IDEAS_PAGE_SIZE));
    expect(first).toMatchObject({ tab: "top", page: 0, hasMore: true });
    const both = withIdeaPage(first, 1, some(IDEAS_PAGE_SIZE, 3));
    expect(both.ideas?.map((i) => i.id)).toEqual(some(1, IDEAS_PAGE_SIZE + 2).map((i) => i.id));
    expect(both).toMatchObject({ tab: "top", page: 1, hasMore: false });
  });
  it("starts over with a first page", () => {
    const again = withIdeaPage(ideaBoard("new", some(1, 2)), 0, some(5, 1));
    expect(again).toMatchObject({ tab: "new", page: 0, hasMore: false });
    expect(again.ideas?.map((i) => i.id)).toEqual([5]);
  });
  it("has nothing more while loading", () => {
    expect(ideaBoard("new", null)).toEqual({ tab: "new", ideas: null, page: 0, hasMore: false });
  });
  it("shows a vote on its own idea only", () => {
    const board = withIdeaVote(ideaBoard("top", some(1, 2)), 2, { voted: false, votes: 3 });
    expect(board.ideas?.map((i) => [i.voted, i.votes])).toEqual([
      [true, 17],
      [false, 3],
    ]);
    expect(withIdeaVote(ideaBoard("top", null), 2, { voted: true, votes: 1 }).ideas).toBeNull();
  });
  it("turns a vote round, never going below zero", () => {
    expect(toggledIdeaVote({ voted: false, votes: 4 })).toEqual({ voted: true, votes: 5 });
    expect(toggledIdeaVote({ voted: true, votes: 5 })).toEqual({ voted: false, votes: 4 });
    expect(toggledIdeaVote({ voted: true, votes: 0 })).toEqual({ voted: false, votes: 0 });
  });
});
