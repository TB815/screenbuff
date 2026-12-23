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
   * "public": everyone can see it, and there is only the 988 line to show its author (an older post).
   * Ask isHeld() whether others can't see something: this one is not held.
   */
  state: "checking" | "staff" | "removed" | "public";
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
 * What its author is told about one thing, or null. `hidden` is whether others really can't see it: an
 * older post that staff are looking at stays public meanwhile, and must not say "only you can see
 * this". If its author may be at risk, they do still get the 988 line.
 */
export function heldMark(
  kind: string,
  rows: readonly HeldRow[] | null | undefined,
  hidden: boolean,
): HeldText | null {
  const row = rows?.find((r) => r.kind === kind);
  const state = row && STATES[row.status];
  if (!row || !state) return null;
  if (!hidden)
    return row.needs_support ? { state: "public", text: null, needsSupport: true } : null;
  return { state, text: row.held_body, needsSupport: row.needs_support };
}

/** Whether others can't see it. Use this, not whether `held` is set, to hide links or previews. */
export function isHeld(held: HeldText | null | undefined): boolean {
  return !!held && held.state !== "public";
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

/** Lines for the author under their words (the shape HeldNote in @screenbuff/ui takes). */
export type HeldNotes = {
  lines: string[];
  /** Whether others can't see the words. False for the 988 line on something public. */
  hidden: boolean;
};

/**
 * The lines to show the author, and only them, under their words: none while the quick check runs, and
 * none for removed words, which aren't shown.
 */
export function heldNotes(held: HeldText | null | undefined): HeldNotes {
  const lines =
    held?.state === "staff" || held?.state === "public"
      ? [
          ...(held.state === "staff" ? [HELD_NOTE_COPY] : []),
          ...(held.needsSupport ? [CRISIS_LINE_COPY] : []),
        ]
      : [];
  return { lines, hidden: isHeld(held) };
}

/** The same where removed words do show: in their form, and on the author's own list. */
export function heldFormNotes(held: HeldText | null | undefined): HeldNotes {
  return held?.state === "removed" ? { lines: [HELD_REMOVED_COPY], hidden: true } : heldNotes(held);
}

/** One set of lines for the name and bio at the top of your own profile. */
export function heldProfileNotes(held: MyProfile["held"] | undefined): HeldNotes {
  const parts = [heldNotes(held?.displayName), heldNotes(held?.bio)];
  return {
    lines: [...new Set(parts.flatMap((p) => p.lines))],
    hidden: parts.some((p) => p.hidden && p.lines.length > 0),
  };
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

/**
 * Reads the saved sign-in, without asking the server. Signed-out visitors can't read held words. One
 * that can't be read counts as signed out, so a bad cookie never breaks a page. Not for forms.
 */
async function hasSession(client: ScreenbuffClient): Promise<boolean> {
  const { data } = await client.auth.getSession();
  return data.session !== null;
}

/** For forms: throws unless there is a sign-in, because without one held words look like none. */
export async function requireSession(client: ScreenbuffClient): Promise<void> {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("not_authenticated");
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

/**
 * readWithHeld for a read that fills a form with the signed-in person's own words. Throws when the
 * sign-in can't be read: the form must show its load error, because one that opened blank would erase
 * the words that are waiting.
 */
export async function readMineWithHeld<R extends Answer>(
  client: ScreenbuffClient,
  read: (held: boolean) => PromiseLike<R>,
): Promise<R> {
  await requireSession(client);
  return readWithHeld(true, read);
}

/** Things whose held words can't come along with the row itself. */
export type HeldTarget = { kind: "profile" } | { kind: "idea"; ids: readonly number[] };

/**
 * The signed-in person's own held rows for their profile or some ideas. Throws when the read fails.
 * Nothing when signed out; if a form depends on it, call requireSession() first.
 */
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
 * The signed-in person's OWN profile with their waiting name and bio put back. Throws when it can't
 * tell, so a form never opens as if there were none. A page that only shows the profile passes
 * `{ form: false }`: then a sign-in that can't be read counts as nothing held.
 */
export async function withMyHeldProfile(
  client: ScreenbuffClient,
  profile: Profile,
  { form = true }: { form?: boolean } = {},
): Promise<MyProfile> {
  if (form) await requireSession(client);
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
 * Ideas with a mark on the ones of yours that staff are checking or others can't see. `username` is the signed-in
 * person's. Asks only when one of the ideas is theirs.
 */
export async function withMyHeldIdeas<
  T extends { id: number; authorUsername: string | null; hidden: boolean },
>(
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
      idea.hidden,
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
