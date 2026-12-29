import { ensureTitle, type SearchResult } from "./catalog";
import {
  HELD_COLUMNS,
  heldMark,
  heldNotes,
  type HeldRow,
  type HeldText,
  kickChecks,
  readWithHeld,
  withMyHeldText,
} from "./checks";
import type { ScreenbuffClient } from "./client";
import {
  currentUserId,
  currentUserIdOrNull,
  isForbidden,
  USER_ROW_COLUMNS,
  type UserRow,
} from "./current-user";
import { SafetyError, safetyErrorCopy, safetyErrorFrom } from "./safety";
import { TITLE_CARD_COLUMNS, type TitleCard } from "./logs";

export const LIST_NAME_MAX = 100;
export const LIST_DESCRIPTION_MAX = 1000;
export const LIST_NOTE_MAX = 280;
export const LIST_MAX_ENTRIES = 500;

export type ListReason =
  | "duplicate"
  | "full"
  | "reorder_mismatch"
  | "not_a_friend"
  | "not_collaborative"
  | "forbidden"
  | "not_in_list"
  | "invite_not_found"
  | "cannot_invite_self"
  | "user_not_found"
  | "own_list"
  | "note_too_long"
  | "description_too_long";

export class ListError extends Error {
  readonly reason: ListReason;
  constructor(reason: ListReason) {
    super(`list_${reason}`);
    this.name = "ListError";
    this.reason = reason;
  }
}

// Postgres message text (as piece 2's Top5Error does) -> reason. 42501 is "not allowed".
const MESSAGE_REASONS: readonly [string, ListReason][] = [
  ["list_duplicate", "duplicate"],
  ["list_full", "full"],
  ["list_reorder_mismatch", "reorder_mismatch"],
  ["not_a_friend", "not_a_friend"],
  ["list_not_collaborative", "not_collaborative"],
  ["not_in_list", "not_in_list"],
  ["invite_not_found", "invite_not_found"],
  ["cannot_invite_self", "cannot_invite_self"],
  ["user_not_found", "user_not_found"],
  ["cannot_like_own_list", "own_list"],
  // Length checks on the tables, by constraint name.
  ["list_entries_note_length", "note_too_long"],
  ["lists_description_length", "description_too_long"],
];

function fail(error: { code?: string; message: string }): never {
  const limited = safetyErrorFrom(error);
  if (limited && limited.reason !== "user_not_found") throw limited;
  if (isForbidden(error)) throw new ListError("forbidden");
  for (const [text, reason] of MESSAGE_REASONS) {
    if (error.message.includes(text)) throw new ListError(reason);
  }
  throw error;
}

export type ListInput = {
  name: string;
  description: string | null;
  ranked: boolean;
  collaborative: boolean;
};

export type ListNameCheck =
  { ok: true; value: string } | { ok: false; reason: "empty" | "too_long" };

// Same rule as the lists table: 1 to 100 characters once trimmed. Counted by code point, as
// Postgres does, so an emoji is one character.
export function validateListName(name: string): ListNameCheck {
  const value = name.trim();
  if (value.length === 0) return { ok: false, reason: "empty" };
  if (Array.from(value).length > LIST_NAME_MAX) return { ok: false, reason: "too_long" };
  return { ok: true, value };
}

/** What to say about a list name that isn't allowed. */
export function listNameErrorCopy(reason: "empty" | "too_long"): string {
  return reason === "empty"
    ? "Give your list a name."
    : `Keep the name to ${LIST_NAME_MAX} characters.`;
}

/** The New list form before anything is filled in. */
export const BLANK_LIST: ListInput = {
  name: "",
  description: null,
  ranked: false,
  collaborative: false,
};

/** Moves one entry of a list to a new place and returns the new order (the input is untouched). */
export function moveEntry(ids: readonly number[], from: number, to: number): number[] {
  const next = [...ids];
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < ids.length;
  if (!inRange(from) || !inRange(to) || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

export async function createList(client: ScreenbuffClient, input: ListInput): Promise<number> {
  const { data, error } = await client.rpc("create_list", {
    p_name: input.name,
    p_description: input.description ?? undefined,
    p_ranked: input.ranked,
    p_collaborative: input.collaborative,
  });
  if (error) fail(error);
  kickChecks(client);
  return data;
}

/** The title id in "/lists/new?add={titleId}" (from "Add to list"), or null. */
export function titleIdFromParam(param: string | string[] | undefined): number | null {
  return typeof param === "string" && /^\d+$/.test(param) ? Number(param) : null;
}

/** Makes a list, with a title already on it when given. Returns the list's id. */
export async function createListWithTitle(
  client: ScreenbuffClient,
  input: ListInput,
  titleId: number | null,
): Promise<number> {
  const id = await createList(client, input);
  // The list exists now; if adding the title fails, it can be added from the list's page.
  if (titleId !== null) await addToList(client, id, titleId, null).catch(() => {});
  return id;
}

/** Owner only. */
export async function updateList(
  client: ScreenbuffClient,
  listId: number,
  input: ListInput,
): Promise<void> {
  const { error } = await client.rpc("update_list", {
    p_list_id: listId,
    p_name: input.name,
    p_description: input.description ?? "",
    p_ranked: input.ranked,
    p_collaborative: input.collaborative,
  });
  if (error) fail(error);
  kickChecks(client);
}

/** Owner only. */
export async function deleteList(client: ScreenbuffClient, listId: number): Promise<void> {
  const { error } = await client.rpc("delete_list", { p_list_id: listId });
  if (error) fail(error);
}

/** Adds a title at the end. The owner and accepted collaborators may do this. */
export async function addToList(
  client: ScreenbuffClient,
  listId: number,
  titleId: number,
  note: string | null,
): Promise<void> {
  const { error } = await client.rpc("add_to_list", {
    p_list_id: listId,
    p_title_id: titleId,
    p_note: note ?? undefined,
  });
  if (error) fail(error);
  if (note) kickChecks(client);
}

/** A title's "movie:123" key (media type and TMDB id), which search results have too. */
export const titleKey = (t: { media_type?: string | null; tmdb_id: number }): string =>
  `${t.media_type}:${t.tmdb_id}`;

/** Adds a search result to a list. It may not be stored yet, so this stores it first. */
export async function addSearchResultToList(
  client: ScreenbuffClient,
  listId: number,
  result: Pick<SearchResult, "media_type" | "tmdb_id">,
): Promise<void> {
  if (!result.media_type) throw new Error("not_a_title");
  const stored = await ensureTitle(client, result.media_type, result.tmdb_id);
  if (stored.status !== "ok") throw new Error(stored.status);
  await addToList(client, listId, stored.title_id, null);
}

export async function removeFromList(
  client: ScreenbuffClient,
  listId: number,
  titleId: number,
): Promise<void> {
  const { error } = await client.rpc("remove_from_list", {
    p_list_id: listId,
    p_title_id: titleId,
  });
  if (error) fail(error);
}

export async function setListNote(
  client: ScreenbuffClient,
  listId: number,
  titleId: number,
  note: string | null,
): Promise<void> {
  const { error } = await client.rpc("set_list_note", {
    p_list_id: listId,
    p_title_id: titleId,
    p_note: note ?? "",
  });
  if (error) fail(error);
  if (note) kickChecks(client);
}

/** `titleIds` is the whole list in its new order: every current title, once. */
export async function reorderList(
  client: ScreenbuffClient,
  listId: number,
  titleIds: readonly number[],
): Promise<void> {
  const { error } = await client.rpc("reorder_list", {
    p_list_id: listId,
    p_title_ids: [...titleIds],
  });
  if (error) fail(error);
}

export type ListEntry = {
  position: number;
  /** One you wrote shows while it waits to be checked, and `held` says so. */
  note: string | null;
  held: HeldText | null;
  addedAt: string;
  /** Username of whoever added it; null if that account was deleted or is hidden from the viewer. */
  addedBy: string | null;
  title: TitleCard;
};

export type ListDetail = {
  id: number;
  name: string;
  description: string | null;
  isRanked: boolean;
  isCollaborative: boolean;
  createdAt: string;
  updatedAt: string;
  owner: UserRow;
  entries: ListEntry[];
  /** Accepted collaborators the viewer may see (empty while the list isn't collaborative). */
  collaborators: UserRow[];
  canEdit: boolean;
  likeCount: number;
  likedByMe: boolean;
  /** Set on your own list while its name or description keeps it hidden from others. */
  held: HeldText | null;
};

/** A list as read with its check, which only its owner gets. */
type HeldListRow = { held_at?: string | null; held?: HeldRow[] };
const heldList = (l: HeldListRow) => heldMark("list", l.held, !!l.held_at);
const HELD_LIST = `, held_at, held:content_checks(${HELD_COLUMNS})`;

type ListRowJoined = HeldListRow & {
  id: number;
  name: string;
  description: string | null;
  is_ranked: boolean;
  is_collaborative: boolean;
  created_at: string;
  updated_at: string;
  owner: UserRow;
};

/** A list with its owner, entries, collaborators and likes. Null when it's missing or hidden. */
export async function getList(
  client: ScreenbuffClient,
  listId: number,
): Promise<ListDetail | null> {
  const me = await currentUserIdOrNull(client);
  const { data: list, error } = await readWithHeld(me !== null, (held) =>
    client
      .from("lists")
      .select(
        `id, name, description, is_ranked, is_collaborative, created_at, updated_at,
       owner:profiles!owner_id(${USER_ROW_COLUMNS})${held ? HELD_LIST : ""}`,
      )
      .eq("id", listId)
      .maybeSingle(),
  );
  if (error) throw error;
  if (!list) return null;
  const row = list as unknown as ListRowJoined;

  const [entries, adders, collaborators, canEdit, likeCount, likedByMe] = await Promise.all([
    readWithHeld(me !== null, (held) =>
      client
        .from("list_entries")
        .select(
          `position, note, added_at, title:titles!inner(${TITLE_CARD_COLUMNS})${
            held ? `, held:content_checks!content_checks_list_note_fkey(${HELD_COLUMNS})` : ""
          }`,
        )
        .eq("list_id", listId)
        .order("position"),
    ),
    // added_by itself isn't readable: the database only names people the viewer may see.
    client.rpc("list_entry_adders", { p_list_id: listId }),
    row.is_collaborative
      ? client
          .from("list_collaborators")
          .select(`user:profiles!user_id!inner(${USER_ROW_COLUMNS})`)
          .eq("list_id", listId)
          .eq("status", "accepted")
          .order("invited_at")
      : Promise.resolve({ data: [], error: null }),
    me
      ? client.rpc("can_edit_list", { p_list_id: listId })
      : Promise.resolve({ data: false, error: null }),
    client.rpc("list_like_count", { p_list_id: listId }),
    me
      ? client
          .from("list_likes")
          .select("list_id")
          .eq("list_id", listId)
          .eq("user_id", me)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const result of [entries, adders, collaborators, canEdit, likeCount, likedByMe]) {
    if (result.error) throw result.error;
  }

  const addedBy = new Map(adders.data?.map((a) => [a.title_id, a.username]));
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isRanked: row.is_ranked,
    isCollaborative: row.is_collaborative,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    owner: row.owner,
    entries: (
      entries.data as unknown as {
        position: number;
        note: string | null;
        added_at: string;
        title: TitleCard;
        held?: HeldRow[];
      }[]
    ).map((e) => {
      const { note, held } = withMyHeldText({ note: e.note }, "note", e.held, "list_note");
      return {
        position: e.position,
        note,
        held,
        addedAt: e.added_at,
        addedBy: addedBy.get(e.title.id) ?? null,
        title: e.title,
      };
    }),
    collaborators: (collaborators.data as unknown as { user: UserRow }[]).map((c) => c.user),
    // Never for someone whose sign-in wasn't there for the reads above: their held notes would look blank.
    canEdit: me !== null && canEdit.data === true,
    likeCount: likeCount.data ?? 0,
    likedByMe: likedByMe.data !== null,
    held: heldList(row),
  };
}

export type ListSummary = {
  id: number;
  name: string;
  isRanked: boolean;
  isCollaborative: boolean;
  count: number;
  /** Poster paths of the first 4 titles (null where a title has no poster). */
  posters: (string | null)[];
  updatedAt: string;
  /** Set on your own list while it is being checked or after it was removed. */
  held?: HeldText | null;
};

/** "Ranked · With friends" (and whether others can't see it), or undefined for a plain list. */
export function listSummaryLabel(
  list: Pick<ListSummary, "isRanked" | "isCollaborative" | "held">,
): string | undefined {
  return (
    [
      list.isRanked ? "Ranked" : null,
      list.isCollaborative ? "With friends" : null,
      list.held?.state === "removed" ? "Removed by Screenbuff" : null,
      ...heldNotes(list.held).lines,
    ]
      .filter(Boolean)
      .join(" · ") || undefined
  );
}

const SUMMARY_COLUMNS = `id, name, is_ranked, is_collaborative, updated_at, entry_count,
  preview:list_entries(position, title:titles(poster_path))`;

type SummaryRow = HeldListRow & {
  id: number;
  name: string;
  is_ranked: boolean;
  is_collaborative: boolean;
  updated_at: string;
  entry_count: number;
  preview: { title: { poster_path: string | null } | null }[];
};

const toSummary = (l: SummaryRow): ListSummary => ({
  id: l.id,
  name: l.name,
  isRanked: l.is_ranked,
  isCollaborative: l.is_collaborative,
  count: l.entry_count,
  posters: l.preview.map((p) => p.title?.poster_path ?? null),
  updatedAt: l.updated_at,
  held: heldList(l),
});

/** A person's lists, most recently changed first, each with its size and a poster strip. */
export async function getUserLists(
  client: ScreenbuffClient,
  userId: string,
): Promise<ListSummary[]> {
  const { data, error } = await readWithHeld(client, (held) =>
    client
      .from("lists")
      .select(`${SUMMARY_COLUMNS}${held ? HELD_LIST : ""}`)
      .eq("owner_id", userId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .order("position", { referencedTable: "preview" })
      .limit(4, { referencedTable: "preview" }),
  );
  if (error) throw error;
  return (data as unknown as SummaryRow[]).map(toSummary);
}

/** Someone else's list you're on. */
export type SharedList = ListSummary & {
  owner: UserRow;
  /** You haven't answered the invitation yet. */
  invited: boolean;
};

/** "Invited · by @alice", or "by @alice" once accepted. */
export function sharedListLabel(list: Pick<SharedList, "invited" | "owner">): string {
  return [list.invited ? "Invited" : null, `by @${list.owner.username}`]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The lists of friends that the signed-in person is on or invited to: invitations first, then the
 * most recently changed. Left out while the owner has the list closed to friends.
 */
export async function getSharedLists(client: ScreenbuffClient): Promise<SharedList[]> {
  const me = await currentUserId(client);
  const { data, error } = await client
    .from("list_collaborators")
    .select(
      `status, list:lists!inner(${SUMMARY_COLUMNS}, owner:profiles!owner_id(${USER_ROW_COLUMNS}))`,
    )
    .eq("user_id", me)
    .eq("list.is_collaborative", true)
    .order("position", { referencedTable: "list.preview" })
    .limit(4, { referencedTable: "list.preview" });
  if (error) throw error;
  return (data as unknown as { status: string; list: SummaryRow & { owner: UserRow } }[])
    .map(({ status, list }) => ({
      ...toSummary(list),
      owner: list.owner,
      invited: status === "invited",
    }))
    .sort(
      (a, b) =>
        Number(b.invited) - Number(a.invited) ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.id - a.id,
    );
}

export type ListContaining = { listId: number; name: string; contains: boolean };

/** The lists the signed-in person can add to (their own, and ones they edit), for "Add to list". */
export async function getListsContaining(
  client: ScreenbuffClient,
  titleId: number,
): Promise<ListContaining[]> {
  const me = await currentUserId(client);
  const [owned, shared] = await Promise.all([
    client.from("lists").select("id, name, updated_at").eq("owner_id", me),
    client
      .from("list_collaborators")
      .select("list:lists!inner(id, name, updated_at, is_collaborative)")
      .eq("user_id", me)
      .eq("status", "accepted"),
  ]);
  if (owned.error) throw owned.error;
  if (shared.error) throw shared.error;
  type Candidate = { id: number; name: string; updated_at: string };
  const sharedLists = (
    shared.data as unknown as { list: Candidate & { is_collaborative: boolean } }[]
  )
    .map((c) => c.list)
    .filter((l) => l.is_collaborative);
  // Being on a list isn't enough: edit rights also need the owner to still be a friend.
  const editable = await Promise.all(
    sharedLists.map(async (l) => {
      const { data, error } = await client.rpc("can_edit_list", { p_list_id: l.id });
      if (error) throw error;
      return data ? l : null;
    }),
  );
  const lists: Candidate[] = [
    ...owned.data,
    ...editable.filter((l): l is NonNullable<typeof l> => !!l),
  ];
  if (lists.length === 0) return [];
  const { data: held, error } = await client
    .from("list_entries")
    .select("list_id")
    .eq("title_id", titleId)
    .in(
      "list_id",
      lists.map((l) => l.id),
    );
  if (error) throw error;
  const containing = new Set(held.map((h) => h.list_id));
  return lists
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id)
    .map((l) => ({ listId: l.id, name: l.name, contains: containing.has(l.id) }));
}

/** Owner only. The person must be a friend (you follow each other) and the list collaborative. */
export async function inviteCollaborator(
  client: ScreenbuffClient,
  listId: number,
  username: string,
): Promise<void> {
  const { error } = await client.rpc("invite_collaborator", {
    p_list_id: listId,
    p_username: username,
  });
  if (error) fail(error);
}

export async function answerListInvite(
  client: ScreenbuffClient,
  listId: number,
  accept: boolean,
): Promise<void> {
  const { error } = await client.rpc("answer_list_invite", {
    p_list_id: listId,
    p_accept: accept,
  });
  if (error) fail(error);
}

/** Leaves a list you collaborate on (or drops an invite). */
export async function leaveList(client: ScreenbuffClient, listId: number): Promise<void> {
  const { error } = await client.rpc("leave_list", { p_list_id: listId });
  if (error) fail(error);
}

/** Owner only. */
export async function removeCollaborator(
  client: ScreenbuffClient,
  listId: number,
  username: string,
): Promise<void> {
  const { error } = await client.rpc("remove_collaborator", {
    p_list_id: listId,
    p_username: username,
  });
  if (error) fail(error);
}

export async function likeList(client: ScreenbuffClient, listId: number): Promise<void> {
  const me = await currentUserId(client);
  const { error } = await client
    .from("list_likes")
    .upsert({ user_id: me, list_id: listId }, { ignoreDuplicates: true });
  if (error) fail(error);
}

export async function unlikeList(client: ScreenbuffClient, listId: number): Promise<void> {
  const me = await currentUserId(client);
  const { error } = await client
    .from("list_likes")
    .delete()
    .eq("list_id", listId)
    .eq("user_id", me);
  if (error) throw error;
}

/**
 * People invited to a list who haven't answered yet, oldest invite first. The owner sees all of
 * them; an invitee sees only themselves (so "is there an invite for me?" is a check for your id).
 */
export async function getListInvites(client: ScreenbuffClient, listId: number): Promise<UserRow[]> {
  const { data, error } = await client
    .from("list_collaborators")
    .select(`user:profiles!user_id!inner(${USER_ROW_COLUMNS})`)
    .eq("list_id", listId)
    .eq("status", "invited")
    .order("invited_at");
  if (error) throw error;
  return (data as unknown as { user: UserRow }[]).map((c) => c.user);
}

/** Friendly words for a list change that fails. */
export const LIST_ERROR_COPY = {
  duplicate: "That's already on this list.",
  full: `A list can hold up to ${LIST_MAX_ENTRIES} titles.`,
  reorder_mismatch: "This list changed while you were editing. Reload to see the latest.",
  not_a_friend: "You can only invite people who follow you back.",
  not_collaborative: "Turn on 'Friends can add to this list' in Edit list.",
  forbidden: "You can't change this list.",
  invite_not_found: "That invitation is no longer open.",
  user_not_found: "This account no longer exists.",
  own_list: "You can't like your own list.",
  note_too_long: `Notes can be up to ${LIST_NOTE_MAX} characters.`,
  description_too_long: `Descriptions can be up to ${LIST_DESCRIPTION_MAX.toLocaleString("en-US")} characters.`,
} satisfies Partial<Record<ListReason, string>>;

/** What to tell people when a list change fails. `fallback` is for a reason we don't know. */
export function listErrorCopy(
  error: unknown,
  fallback = "Something went wrong. Try again.",
): string {
  if (error instanceof SafetyError) return safetyErrorCopy(error, { fallback });
  const known: Partial<Record<ListReason, string>> = LIST_ERROR_COPY;
  const copy = error instanceof ListError ? known[error.reason] : undefined;
  return copy ?? fallback;
}
