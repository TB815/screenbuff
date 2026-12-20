// The automatic checks, from the author's side. New text is read before others can see it; until
// then the database keeps it apart (content_checks) and only its author can read it there. The
// helpers here put a person's own waiting words back where they wrote them, so to them nothing looks
// different, and keep those words in every form, so saving a form can never erase them.
import type { ScreenbuffClient } from "./client";
import type { Profile } from "./profile";
import { CRISIS_LINE_COPY } from "./safety";

/** A row of content_checks, as its author may read it. Nobody gets anyone else's. */
export type HeldRow = {
  kind: string;
  /** The waiting (or removed) words. Null for a comment, list or idea, which keep their own words. */
  held_body: string | null;
  status: string;
  needs_support: boolean;
  episode_id?: number | null;
  idea_id?: number | null;
};

/** What the author is told about words of theirs that others can't see. */
export type HeldText = {
  /**
   * "checking": the quick check is still running, so nothing is said.
   * "staff": a person has to look, so there is a note.
   * "removed": the check took it down. Never show the words as published; only forms keep them.
   */
  state: "checking" | "staff" | "removed";
  /** Their words, for the form. Null for a comment, list or idea, which keep their own words. */
  text: string | null;
  /** Staff are looking because the author may be at risk: show them the 988 line. */
  needsSupport: boolean;
};

const STATES: Record<string, HeldText["state"]> = {
  pending: "checking",
  needs_claude: "checking",
  needs_staff: "staff",
  rejected: "removed",
};
/** The statuses in which words are waiting (not approved or removed). */
export const WAITING_STATUSES = ["pending", "needs_claude", "needs_staff"] as const;

export const HELD_NOTE_COPY = "Only you can see this while we check it.";
export const HELD_REMOVED_COPY =
  "This was removed, so only you can see it. Change the words and save to have it checked again.";

/**
 * What is held of one thing, or null. `hidden` is whether others really can't see it: an older post
 * that staff are looking at stays public meanwhile, and must not say "only you can see this".
 */
export function heldMark(
  kind: string,
  rows: readonly HeldRow[] | null | undefined,
  hidden: boolean,
): HeldText | null {
  const row = rows?.find((r) => r.kind === kind);
  const state = row && STATES[row.status];
  if (!row || !state || !hidden) return null;
  return { state, text: row.held_body, needsSupport: row.needs_support };
}

/**
 * A row with its author's waiting words put back in `column`. Rows that hold nothing of theirs
 * (everyone else's, since the database gives nobody another person's words) come back as they were.
 * Removed words are only in `held`, never in the column.
 */
export function withMyHeldText<T extends object, K extends keyof T>(
  row: T,
  column: K,
  rows: readonly HeldRow[] | null | undefined,
  kind: string = String(column),
): T & { held: HeldText | null } {
  const found = rows?.find((r) => r.kind === kind);
  const held = heldMark(kind, rows, found?.held_body != null);
  if (!held || held.state === "removed" || row[column] != null) return { ...row, held };
  return { ...row, [column]: held.text, held };
}

/** What a form opens with: the public words, the waiting ones, or the ones that were removed. */
export function heldFormText(
  shown: string | null | undefined,
  held: HeldText | null | undefined,
): string {
  return shown ?? held?.text ?? "";
}

/**
 * The lines to show the author under their waiting words: none while the quick check runs, and none
 * for removed words, which aren't shown.
 */
export function heldNotes(held: HeldText | null | undefined): string[] {
  if (held?.state !== "staff") return [];
  return held.needsSupport ? [HELD_NOTE_COPY, CRISIS_LINE_COPY] : [HELD_NOTE_COPY];
}

/** The same where removed words do show: in their form, and on the author's own list. */
export function heldFormNotes(held: HeldText | null | undefined): string[] {
  return held?.state === "removed" ? [HELD_REMOVED_COPY] : heldNotes(held);
}

// ---------------------------------------------------------------- reading

/** The embed that brings held words along in the same request (so they can't disagree with the row). */
export const HELD_COLUMNS = "kind, held_body, status, needs_support";

// Remove after piece 5 part 2 is live: the website goes live a few minutes before the database
// update. Without the table nothing can be held. Any other error is a real one and is thrown.
function isMissingChecks(error: { code?: string; message?: string }): boolean {
  const message = error.message ?? "";
  if (["PGRST200", "PGRST205", "42P01"].includes(error.code ?? "")) {
    return message.includes("content_checks");
  }
  return (
    (error.code === "42703" || error.code === "PGRST204") &&
    /content_checks|held_at|needs_support/.test(message)
  );
}

/** Reads the saved sign-in, without asking the server. Signed-out visitors can't read held words. */
async function hasSession(client: ScreenbuffClient): Promise<boolean> {
  const { data } = await client.auth.getSession();
  return data.session !== null;
}

type Answer = { error: { code?: string; message: string } | null };

/**
 * Runs a read that brings held words along when `held` is true: that is when someone is signed in
 * (pass that when you already know) and the database has the table. Errors come back like from any other read, for the caller to throw.
 */
export async function readWithHeld<R extends Answer>(
  signedIn: ScreenbuffClient | boolean,
  read: (held: boolean) => PromiseLike<R>,
): Promise<R> {
  if (typeof signedIn === "boolean" ? signedIn : await hasSession(signedIn)) {
    const result = await read(true);
    if (!result.error || !isMissingChecks(result.error)) return result;
  }
  return read(false);
}

/** Things whose held words can't come along with the row itself. */
export type HeldTarget = { kind: "profile" } | { kind: "idea"; ids: readonly number[] };

/** The signed-in person's own held rows for their profile or some ideas. Throws if it can't tell. */
export async function getMyHeldText(
  client: ScreenbuffClient,
  target: HeldTarget,
): Promise<HeldRow[]> {
  if (target.kind === "idea" && target.ids.length === 0) return [];
  if (!(await hasSession(client))) return [];
  const rows = client.from("content_checks").select(`${HELD_COLUMNS}, idea_id`);
  const { data, error } = await (target.kind === "profile"
    ? rows.in("kind", ["display_name", "bio"])
    : rows.eq("kind", "idea").in("idea_id", [...target.ids]));
  if (error) {
    if (isMissingChecks(error)) return [];
    throw error;
  }
  return data;
}

export type MyProfile = Profile & { held: { displayName: HeldText | null; bio: HeldText | null } };

/**
 * The signed-in person's OWN profile with their waiting name and bio put back. Only asks when one of
 * them is empty. Throws when it can't tell, so a form never opens as if there were none.
 */
export async function withMyHeldProfile(
  client: ScreenbuffClient,
  profile: Profile,
): Promise<MyProfile> {
  if (profile.display_name !== null && profile.bio !== null) {
    return { ...profile, held: { displayName: null, bio: null } };
  }
  const rows = await getMyHeldText(client, { kind: "profile" });
  let current = profile;
  // Approved, yet empty in what we read before: it went public between the two reads.
  if (
    rows.some((r) => r.status === "approved" && profile[r.kind as "display_name" | "bio"] === null)
  ) {
    const { data, error } = await client.from("profiles").select("*").eq("id", profile.id).single();
    if (error) throw error;
    current = data;
  }
  const name = withMyHeldText(current, "display_name", rows);
  const bio = withMyHeldText(current, "bio", rows);
  return {
    ...current,
    display_name: name.display_name,
    bio: bio.bio,
    held: { displayName: name.held, bio: bio.held },
  };
}

/**
 * Ideas with a mark on the ones of yours that others can't see yet. `username` is the signed-in
 * person's. Asks only when one of the ideas is theirs.
 */
export async function withMyHeldIdeas<T extends { id: number; authorUsername: string | null }>(
  client: ScreenbuffClient,
  ideas: readonly T[],
  username: string | null,
): Promise<(T & { held: HeldText | null })[]> {
  const mine = username === null ? [] : ideas.filter((i) => i.authorUsername === username);
  const rows = await getMyHeldText(client, { kind: "idea", ids: mine.map((i) => i.id) });
  return ideas.map((idea) => ({
    ...idea,
    held: heldMark(
      "idea",
      rows.filter((r) => r.idea_id === idea.id),
      true,
    ),
  }));
}

// ---------------------------------------------------------------- waking the check

/**
 * Wakes the `checks` function after new words are saved, so others see them sooner. Never waits and
 * never throws: a regular background run picks up whatever this misses. Does nothing signed out.
 */
export function kickChecks(client: ScreenbuffClient): void {
  void (async () => {
    try {
      if (await hasSession(client)) await client.functions.invoke("checks", { body: {} });
    } catch {
      // Left for the background run.
    }
  })();
}
