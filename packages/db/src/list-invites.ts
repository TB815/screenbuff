// "Invite a friend" on a collaborative list, shared by the web and the app.
import type { ScreenbuffClient } from "./client";
import type { UserRow } from "./current-user";
import { ListError, listErrorCopy } from "./lists";
import { listFollowers, listFollowing } from "./social";
import { validateUsername } from "./username";

/** Friends follow each other. Only the newest 50 each way are checked, so these are suggestions. */
export async function listFriends(client: ScreenbuffClient, userId: string): Promise<UserRow[]> {
  const [followers, following] = await Promise.all([
    listFollowers(client, userId),
    listFollowing(client, userId),
  ]);
  const followerIds = new Set(followers.map((u) => u.id));
  return following.filter((u) => followerIds.has(u.id));
}

/** These people's usernames, lowercase. */
export const usernamesOf = (people: UserRow[]): Set<string> =>
  new Set(people.map((p) => p.username?.toLowerCase() ?? ""));

/** What to offer for what has been typed so far. `friends` is null until they load. */
export function inviteChoices({
  text,
  friends,
  members,
  ownerUsername,
}: {
  text: string;
  friends: UserRow[] | null;
  /** Already collaborating: not offered. */
  members: UserRow[];
  ownerUsername: string;
}): {
  query: string;
  /** Friends to suggest. */
  shown: UserRow[];
  /** The typed name is already on the list. */
  isMember: boolean;
  /** A full username that isn't already suggested, or null. */
  typed: string | null;
} {
  const query = text.trim().toLowerCase().replace(/^@/, "");
  const memberNames = usernamesOf(members);
  const shown = (friends ?? []).filter(
    (f) =>
      !memberNames.has(f.username?.toLowerCase() ?? "") &&
      (!query ||
        f.username?.toLowerCase().includes(query) ||
        f.display_name?.toLowerCase().includes(query)),
  );
  const isMember = memberNames.has(query);
  const typed =
    friends !== null &&
    validateUsername(query).ok &&
    !isMember &&
    query !== ownerUsername.toLowerCase() &&
    !usernamesOf(shown).has(query)
      ? query
      : null;
  return { query, shown, isMember, typed };
}

/** What to say when an invitation fails. */
export function inviteErrorCopy(error: unknown): string {
  // Here it is usually a typing mistake, not a deleted account.
  if (error instanceof ListError && error.reason === "user_not_found") {
    return "There's no account with that username.";
  }
  return listErrorCopy(error);
}
