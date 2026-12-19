// What the ideas screens show, apart from React so it can be tested without a phone.
import {
  ideaBoard,
  ideaVoteLog,
  latestOnly,
  toggledIdeaVote,
  withIdeaPage,
  withIdeaVote,
  type Idea,
  type IdeaBoard,
  type IdeaTab,
  type IdeaVote,
} from "@screenbuff/db";

type VoteListener = (id: number, vote: IdeaVote, saving: boolean) => void;

/**
 * Votes, shared by the board and the idea pages opened on top of it, so a vote made on one shows on
 * the other. `mark` and `apply` keep a list asked for before a vote from undoing it (ideaVoteLog).
 */
export function ideaVotes(save: (id: number, on: boolean) => Promise<number>) {
  const log = ideaVoteLog();
  const listeners = new Set<VoteListener>();
  const tell: VoteListener = (...change) => listeners.forEach((listen) => listen(...change));
  return {
    mark: log.mark,
    apply: log.apply,
    subscribe(listener: VoteListener): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /**
     * Votes, or takes the vote back: shown at once, and put back (then thrown) if saving fails.
     * Null, doing nothing, while an earlier vote on the same idea is being saved.
     */
    async cast(idea: IdeaVote & { id: number }): Promise<IdeaVote | null> {
      const after = toggledIdeaVote(idea);
      if (!log.start(idea.id, after)) return null;
      tell(idea.id, after, true);
      let settled: IdeaVote = { voted: idea.voted, votes: idea.votes };
      try {
        settled = { voted: after.voted, votes: await save(idea.id, after.voted) };
        return settled;
      } finally {
        log.finish(idea.id, settled);
        tell(idea.id, settled, false);
      }
    },
  };
}
export type IdeaVotes = ReturnType<typeof ideaVotes>;

export type BoardState = IdeaBoard & {
  /** A tab, or more of it, is on its way. */
  loading: boolean;
  failed: boolean;
  /** Ideas whose vote is being saved. */
  voting: ReadonlySet<number>;
};

/** The board on screen. Only the newest request may fill it, so slow answers are dropped. */
export function ideaBoardStore(
  list: (tab: IdeaTab, page: number) => Promise<Idea[]>,
  votes: IdeaVotes,
) {
  let state: BoardState = {
    ...ideaBoard("top", null),
    loading: true,
    failed: false,
    voting: new Set(),
  };
  const latest = latestOnly();
  const listeners = new Set<() => void>();
  const set = (next: Partial<BoardState>) => {
    state = { ...state, ...next };
    listeners.forEach((listen) => listen());
  };

  async function load(tab: IdeaTab, page: number) {
    const request = latest.start();
    const asked = votes.mark();
    set({ ...(page === 0 ? ideaBoard(tab, null) : {}), loading: true, failed: false });
    try {
      const found = await list(tab, page);
      if (!latest.isCurrent(request)) return;
      set({ ...withIdeaPage(state, page, votes.apply(found, asked)), loading: false });
    } catch {
      if (latest.isCurrent(request)) set({ loading: false, failed: true });
    }
  }

  /** Loads every page showing again, without clearing them. If that fails, they stay as they are. */
  async function refresh() {
    const request = latest.start();
    const asked = votes.mark();
    const { tab, page } = state;
    // This replaces a "Show more" still on its way; the button is there to press again.
    if (state.loading) set({ loading: false });
    try {
      const pages = await Promise.all(Array.from({ length: page + 1 }, (_, i) => list(tab, i)));
      if (!latest.isCurrent(request)) return;
      set({
        ...pages.reduce(
          (board, found, i) => withIdeaPage(board, i, votes.apply(found, asked)),
          ideaBoard(tab, null),
        ),
        failed: false,
      });
    } catch {
      // Keep what's showing.
    }
  }

  return {
    get: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Shows votes as they are made, here or on an idea's page. Returns how to stop. */
    connect: () =>
      votes.subscribe((id, vote, saving) => {
        const voting = new Set(state.voting);
        if (saving) voting.add(id);
        else voting.delete(id);
        set({ ...withIdeaVote(state, id, vote), voting });
      }),
    /** The screen came into view: the first load, or a fresh look at what is there. */
    focus: () => void (state.ideas ? refresh() : load(state.tab, 0)),
    open: (tab: IdeaTab) => void load(tab, 0),
    more: () => {
      if (!state.loading) void load(state.tab, state.page + 1);
    },
  };
}
