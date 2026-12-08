import type { ScreenbuffClient } from "./client";
import { getComments, type CommentRow } from "./comments";
import type { UserRow } from "./current-user";
import { getListInvites, type ListDetail } from "./lists";

export type ListExtras = {
  comments: CommentRow[];
  isOwner: boolean;
  /** The viewer has an invitation they haven't answered. */
  invited: boolean;
  /** The owner's unanswered invitations (empty for everyone else). */
  pendingInvites: UserRow[];
};

/** Everything a list's page shows besides the list itself. `viewerId` is null when signed out. */
export async function getListExtras(
  client: ScreenbuffClient,
  list: ListDetail,
  viewerId: string | null,
): Promise<ListExtras> {
  const isOwner = viewerId === list.owner.id;
  const [comments, invites] = await Promise.all([
    getComments(client, { listId: list.id }),
    // Only the owner and the invitee can see an invite, so this is empty for everyone else.
    viewerId && list.isCollaborative ? getListInvites(client, list.id) : Promise.resolve([]),
  ]);
  return {
    comments,
    isOwner,
    invited: !isOwner && invites.some((u) => u.id === viewerId),
    pendingInvites: isOwner ? invites : [],
  };
}
