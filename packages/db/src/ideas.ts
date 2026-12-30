import { type HeldNotes, heldNotes, type HeldText, kickChecks } from "./checks";
import type { ScreenbuffClient } from "./client";
import { SAFETY_ERROR_COPY } from "./safety";

// ---------------------------------------------------------------- tabs, statuses and names

export type IdeaTab = "top" | "new" | "planned" | "shipped";
export type IdeaStatus = "under_review" | "planned" | "in_progress" | "shipped" | "declined";

/** The board's tabs, in order. */
export const IDEA_TABS: readonly { id: IdeaTab; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "new", label: "New" },
  { id: "planned", label: "Planned" },
  { id: "shipped", label: "Shipped" },
];

/** The tab an address asks for (?tab=): Top when it names none, or one we don't have. */
export function ideaTabFrom(param: string | string[] | null | undefined): IdeaTab {
  return IDEA_TABS.find((t) => t.id === param)?.id ?? "top";
}

/** Every status, in order (staff pick from these). */
export const IDEA_STATUSES: readonly { id: IdeaStatus; label: string }[] = [
  { id: "under_review", label: "Under review" },
  { id: "planned", label: "Planned" },
  { id: "in_progress", label: "In progress" },
  { id: "shipped", label: "Shipped" },
  { id: "declined", label: "Declined" },
];

export function ideaStatusLabel(status: IdeaStatus): string {
  return IDEA_STATUSES.find((s) => s.id === status)?.label ?? status;
}

export type Idea = {
  id: number;
  title: string;
  body: string | null;
  status: IdeaStatus;
  votes: number;
  /** Whether the signed-in person voted for it. */
  voted: boolean;
  /** Null for a team idea, or when the author's account is gone. Use ideaAuthorLabel to show it. */
  authorUsername: string | null;
  authorSupporter: boolean;
  createdAt: string;
  /** Posted by Screenbuff itself. */
  isTeam: boolean;
  /** Your own idea, and others can't see it. Always false on other people's. */
  hidden: boolean;
  /** Set on your own idea that is being checked or was removed (by withMyHeldIdeas). */
  held?: HeldText | null;
};

/** Who an idea is from: "Screenbuff", "A former member" or "@username". */
export function ideaAuthorLabel(idea: Pick<Idea, "isTeam" | "authorUsername">): string {
  if (idea.isTeam) return "Screenbuff";
  return idea.authorUsername ? `@${idea.authorUsername}` : "A former member";
}

/** The supporter badge goes only beside a real author who is a supporter. */
export function ideaHasSupporterBadge(
  idea: Pick<Idea, "isTeam" | "authorUsername" | "authorSupporter">,
): boolean {
  return !idea.isTeam && idea.authorUsername !== null && idea.authorSupporter;
}

/** The lines on your own idea that is being checked or was removed. An idea can't be edited after it's sent. */
export function ideaHeldNotes(idea: Pick<Idea, "held">): HeldNotes {
  const { lines, hidden } = heldNotes(idea.held);
  const removed = "This idea was removed, so only you can see it.";
  return { lines: idea.held?.state === "removed" ? [removed, ...lines] : lines, hidden };
}

/**
 * Whether to offer Report. `viewer` is the signed-in person's username, or null. Nobody answers for a
 * team idea, or one whose author has left, so the database refuses reports about those.
 */
export function canReportIdea(
  idea: Pick<Idea, "isTeam" | "authorUsername">,
  viewer: string | null,
): boolean {
  return (
    viewer !== null &&
    !idea.isTeam &&
    idea.authorUsername !== null &&
    idea.authorUsername !== viewer
  );
}

// ---------------------------------------------------------------- errors

// Postgres message text -> reason (the same words).
const IDEA_ERROR_REASONS = [
  "idea_title_length",
  "idea_body_length",
  "daily_limit_reached",
  "links_not_allowed_yet",
  "account_limited",
  "account_suspended",
  "idea_not_found",
  "invalid_merge",
  "invalid_status",
  "not_staff",
] as const;
export type IdeaErrorReason = (typeof IDEA_ERROR_REASONS)[number];

export class IdeaError extends Error {
  readonly reason: IdeaErrorReason;
  constructor(reason: IdeaErrorReason) {
    super(`idea_error_${reason}`);
    this.name = "IdeaError";
    this.reason = reason;
  }
}

const IDEA_ERROR_COPY: Partial<Record<IdeaErrorReason, string>> = {
  idea_title_length: "Ideas can be up to 80 characters.",
  idea_body_length: "Details can be up to 1,000 characters.",
  daily_limit_reached: "You can suggest 3 ideas a day.",
  links_not_allowed_yet: SAFETY_ERROR_COPY.links_not_allowed_yet,
  account_limited: SAFETY_ERROR_COPY.account_limited,
  account_suspended: SAFETY_ERROR_COPY.account_suspended,
  idea_not_found: "This idea isn't here anymore.",
};

/** What to tell people when an idea or vote doesn't save. `fallback` covers every other error. */
export function ideaErrorCopy(
  error: unknown,
  fallback = "Something went wrong. Try again.",
): string {
  return (error instanceof IdeaError && IDEA_ERROR_COPY[error.reason]) || fallback;
}

function failIdea(error: { message: string }): never {
  const reason = IDEA_ERROR_REASONS.find((r) => error.message.includes(r));
  throw reason ? new IdeaError(reason) : error;
}

// ---------------------------------------------------------------- reading

type RawIdea = {
  id: number;
  title: string;
  body: string | null;
  status: string;
  votes: number;
  voted: boolean;
  author_username: string | null;
  author_supporter: boolean;
  created_at: string;
  is_team: boolean;
  /** Missing until the database update that adds the checks. */
  held?: boolean | null;
};

function toIdea(r: RawIdea): Idea {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    status: r.status as IdeaStatus,
    votes: r.votes,
    voted: r.voted,
    authorUsername: r.author_username,
    authorSupporter: r.author_supporter,
    createdAt: r.created_at,
    isTeam: r.is_team,
    hidden: r.held ?? false,
  };
}

export const IDEAS_PAGE_SIZE = 30;

/** One page of a tab. `page` starts at 0; a page shorter than IDEAS_PAGE_SIZE is the last. */
export async function listIdeas(client: ScreenbuffClient, tab: IdeaTab, page = 0): Promise<Idea[]> {
  const { data, error } = await client.rpc("list_ideas", {
    p_tab: tab,
    p_limit: IDEAS_PAGE_SIZE,
    p_offset: page * IDEAS_PAGE_SIZE,
  });
  if (error) throw error;
  return (data as RawIdea[]).map(toIdea);
}

/**
 * One idea; "merged" with the id of the idea it was merged into, so an old link can move on; or
 * null when it isn't there (or this person can't see it).
 */
export async function getIdea(
  client: ScreenbuffClient,
  id: number,
): Promise<{ kind: "idea"; idea: Idea } | { kind: "merged"; mergedInto: number } | null> {
  const { data, error } = await client.rpc("get_idea", { p_id: id });
  if (error) throw error;
  const found = data as unknown as RawIdea | { merged_into: number } | null;
  if (!found) return null;
  if ("merged_into" in found) return { kind: "merged", mergedInto: found.merged_into };
  return { kind: "idea", idea: toIdea(found) };
}

const MAX_MERGES = 5;

/** The idea to show for a link: itself, or the one it was merged into. Null when it isn't there. */
export async function findIdea(client: ScreenbuffClient, id: number): Promise<Idea | null> {
  let next = id;
  for (let hop = 0; hop <= MAX_MERGES; hop++) {
    const found = await getIdea(client, next);
    if (!found) return null;
    if (found.kind === "idea") return found.idea;
    next = found.mergedInto;
  }
  return null;
}

/** The idea id from a link's last part, or null if it isn't one. */
export function parseIdeaParam(param: string): number | null {
  return /^[1-9]\d{0,14}$/.test(param) ? Number(param) : null;
}

// ---------------------------------------------------------------- suggesting and voting

/** Adds an idea (with the author's own vote) and returns its id. Limits throw an IdeaError. */
export async function suggestIdea(
  client: ScreenbuffClient,
  title: string,
  details: string | null,
): Promise<number> {
  const { data, error } = await client.rpc("suggest_idea", {
    p_title: title.trim(),
    p_body: (details?.trim() || null) as string,
  });
  if (error) failIdea(error);
  kickChecks(client);
  return data;
}

/** Votes for an idea, or takes the vote back, and returns the new count. */
export async function voteIdea(client: ScreenbuffClient, id: number, on: boolean): Promise<number> {
  const { data, error } = await client.rpc("vote_idea", { p_idea: id, p_on: on });
  if (error) failIdea(error);
  return data;
}

// ---------------------------------------------------------------- staff only (the database checks)

export async function setIdeaStatus(
  client: ScreenbuffClient,
  id: number,
  status: IdeaStatus,
): Promise<void> {
  const { error } = await client.rpc("staff_set_idea_status", { p_id: id, p_status: status });
  if (error) failIdea(error);
}

/** Moves `from`'s votes to `into` (nobody counts twice); links to `from` then lead to `into`. */
export async function mergeIdea(
  client: ScreenbuffClient,
  from: number,
  into: number,
): Promise<void> {
  const { error } = await client.rpc("staff_merge_idea", { p_from: from, p_into: into });
  if (error) failIdea(error);
}

/** Takes an idea off the board; restoreIdea puts it back. */
export async function removeIdea(client: ScreenbuffClient, id: number): Promise<void> {
  const { error } = await client.rpc("staff_remove_idea", { p_id: id });
  if (error) failIdea(error);
}

export async function restoreIdea(client: ScreenbuffClient, id: number): Promise<void> {
  const { error } = await client.rpc("staff_restore_idea", { p_id: id });
  if (error) failIdea(error);
}

// ---------------------------------------------------------------- votes and lists that cross

export type IdeaVote = { voted: boolean; votes: number };

/** The vote after a press, to show while it is being saved. */
export function toggledIdeaVote({ voted, votes }: IdeaVote): IdeaVote {
  return { voted: !voted, votes: Math.max(0, votes + (voted ? -1 : 1)) };
}

/** A tab's ideas so far. `ideas` is null while loading, or when they couldn't be loaded. */
export type IdeaBoard = { tab: IdeaTab; ideas: Idea[] | null; page: number; hasMore: boolean };

/** A tab showing its first page. */
export function ideaBoard(tab: IdeaTab, ideas: Idea[] | null): IdeaBoard {
  return { tab, ideas, page: 0, hasMore: ideas?.length === IDEAS_PAGE_SIZE };
}

/** The same tab with another page added. Page 0 starts over. */
export function withIdeaPage(board: IdeaBoard, page: number, found: Idea[]): IdeaBoard {
  const shown = page === 0 ? [] : (board.ideas ?? []);
  // New votes can move an idea between pages while we read them, so skip repeats.
  const seen = new Set(shown.map((i) => i.id));
  return {
    tab: board.tab,
    ideas: [...shown, ...found.filter((i) => !seen.has(i.id))],
    page,
    hasMore: found.length === IDEAS_PAGE_SIZE,
  };
}

/** The same tab with one idea's vote changed. */
export function withIdeaVote(board: IdeaBoard, id: number, vote: IdeaVote): IdeaBoard {
  return {
    ...board,
    ideas: board.ideas?.map((i) => (i.id === id ? { ...i, ...vote } : i)) ?? null,
  };
}

/**
 * Remembers the votes made on this screen, so a list of ideas that was asked for before a vote was
 * saved can't put the old count back when it arrives. Also allows one vote at a time on each idea.
 */
export function ideaVoteLog() {
  let clock = 0;
  const log = new Map<number, IdeaVote & { saving: boolean; at: number }>();
  return {
    /** Call when asking for a list; pass the number to `apply` with the answer. */
    mark: () => ++clock,
    /** Starts saving a vote, showing `vote` meanwhile. False while an earlier one is being saved. */
    start(id: number, vote: IdeaVote): boolean {
      if (log.get(id)?.saving) return false;
      log.set(id, { ...vote, saving: true, at: ++clock });
      return true;
    },
    /** The vote is settled: saved (with the count the database gave), or put back after an error. */
    finish(id: number, vote: IdeaVote): void {
      log.set(id, { ...vote, saving: false, at: ++clock });
    },
    /** The list as it should show: votes still being saved, or settled since `asked`, win. */
    apply<T extends IdeaVote & { id: number }>(ideas: T[], asked: number): T[] {
      return ideas.map((idea) => {
        const mine = log.get(idea.id);
        return mine && (mine.saving || mine.at > asked)
          ? { ...idea, voted: mine.voted, votes: mine.votes }
          : idea;
      });
    },
  };
}
