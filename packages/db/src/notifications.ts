import type { ScreenbuffClient } from "./client";
import { isIsoTimestamp, USER_ROW_COLUMNS, type UserRow } from "./current-user";

export const NOTIFICATION_KINDS = [
  "follow",
  "follow_request",
  "follow_accepted",
  "review_like",
  "list_like",
  "comment",
  "mention",
  "list_invite",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** The name of each kind's switch in notification settings. */
export const NOTIFICATION_LABELS: Record<NotificationKind, string> = {
  follow: "New followers",
  follow_request: "Follow requests",
  follow_accepted: "Accepted requests",
  review_like: "Likes on your reviews",
  list_like: "Likes on your lists",
  comment: "Comments",
  mention: "Mentions",
  list_invite: "List invitations",
};

export type NotificationItem = {
  id: number;
  kind: NotificationKind;
  actor: UserRow;
  logId: number | null;
  listId: number | null;
  commentId: number | null;
  /** Name of the title the review is of, when there's a review and you can still see it. */
  titleName: string | null;
  /** Name of the list, when there's a list and you can still see it. */
  listName: string | null;
  createdAt: string;
  readAt: string | null;
  /** Where tapping it goes (see notificationHref). */
  href: string;
};

/** Where tapping a notification goes. The list page redirects to the list's own address. */
export function notificationHref(
  item: Pick<NotificationItem, "kind" | "logId" | "listId"> & {
    actor: { username: string | null };
  },
): string {
  switch (item.kind) {
    case "follow":
    case "follow_accepted":
      return `/u/${item.actor.username}`;
    case "follow_request":
      return "/settings/requests";
    case "review_like":
      return `/review/${item.logId}`;
    case "list_like":
    case "list_invite":
      return `/list/${item.listId}`;
    case "comment":
    case "mention":
      return item.logId !== null ? `/review/${item.logId}` : `/list/${item.listId}`;
  }
}

/** The one-line text of a notification. */
export function notificationText(
  item: Pick<NotificationItem, "kind" | "logId" | "titleName" | "listName"> & {
    actor: { username: string | null };
  },
): string {
  const u = `@${item.actor.username}`;
  const review = `review of ${item.titleName ?? "a title"}`;
  const list = `list ${item.listName ?? ""}`.trim();
  switch (item.kind) {
    case "follow":
      return `${u} followed you`;
    case "follow_request":
      return `${u} asked to follow you`;
    case "follow_accepted":
      return `${u} accepted your follow request`;
    case "review_like":
      return `${u} liked your ${review}`;
    case "list_like":
      return `${u} liked your ${list}`;
    case "comment":
      return `${u} commented on your ${item.logId !== null ? review : list}`;
    case "mention":
      return `${u} mentioned you`;
    case "list_invite":
      return `${u} invited you to edit ${item.listName ?? "a list"}`;
  }
}

export const NOTIFICATIONS_PAGE_SIZE = 30;

/** The bell's spoken name. `unread` is null when we can't tell. */
export function bellLabel(unread: number | null): string {
  return unread === null ? "Notifications" : `Notifications, ${unread} unread`;
}

/** The number on the bell, or null for no badge. */
export function bellBadge(unread: number | null): string | null {
  if (!unread) return null;
  return unread > 99 ? "99+" : String(unread);
}

/** Where the next page starts: the last notification of the page before. */
export type NotificationCursor = { at: string; id: number };

/** The signed-in person's notifications, newest first. */
export async function getNotifications(
  client: ScreenbuffClient,
  options: { before?: NotificationCursor; limit?: number } = {},
): Promise<NotificationItem[]> {
  let query = client
    .from("notifications")
    .select(
      `id, kind, log_id, list_id, comment_id, created_at, read_at,
       actor:profiles!actor_id(${USER_ROW_COLUMNS}),
       log:logs!log_id(title:titles(name)),
       list:lists!list_id(name)`,
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(options.limit ?? NOTIFICATIONS_PAGE_SIZE);
  if (options.before) {
    const { at, id } = options.before;
    if (!isIsoTimestamp(at) || !Number.isInteger(id)) {
      throw new Error("invalid_notification_cursor");
    }
    query = query.or(`created_at.lt."${at}",and(created_at.eq."${at}",id.lt.${id})`);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (
    data as unknown as {
      id: number;
      kind: NotificationKind;
      log_id: number | null;
      list_id: number | null;
      comment_id: number | null;
      created_at: string;
      read_at: string | null;
      actor: UserRow;
      log: { title: { name: string } | null } | null;
      list: { name: string } | null;
    }[]
  ).map((n) => {
    const item = {
      id: n.id,
      kind: n.kind,
      actor: n.actor,
      logId: n.log_id,
      listId: n.list_id,
      commentId: n.comment_id,
      titleName: n.log?.title?.name ?? null,
      listName: n.list?.name ?? null,
      createdAt: n.created_at,
      readAt: n.read_at,
    };
    return { ...item, href: notificationHref(item) };
  });
}

export async function unreadNotificationCount(client: ScreenbuffClient): Promise<number> {
  const { data, error } = await client.rpc("unread_notification_count");
  if (error) throw error;
  return data;
}

/** Marks notifications as read: all of them, or only those up to `before` (a timestamp). */
export async function markNotificationsRead(
  client: ScreenbuffClient,
  before?: string,
): Promise<void> {
  const { error } = await client.rpc("mark_notifications_read", { p_before: before });
  if (error) throw error;
}

/** Which kinds of notification are on. Everything is on until you turn it off. */
export async function getNotificationSettings(
  client: ScreenbuffClient,
): Promise<Record<NotificationKind, boolean>> {
  const { data, error } = await client.from("notification_settings").select("kind, enabled");
  if (error) throw error;
  const settings = Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, true])) as Record<
    NotificationKind,
    boolean
  >;
  for (const row of data) {
    if ((NOTIFICATION_KINDS as readonly string[]).includes(row.kind)) {
      settings[row.kind as NotificationKind] = row.enabled;
    }
  }
  return settings;
}

export async function setNotificationSetting(
  client: ScreenbuffClient,
  kind: NotificationKind,
  enabled: boolean,
): Promise<void> {
  const { error } = await client.rpc("set_notification_setting", {
    p_kind: kind,
    p_enabled: enabled,
  });
  if (error) throw error;
}
