import { markNotificationsRead, unreadNotificationCount } from "@screenbuff/db";
import { supabase } from "./supabase";

let marking: Promise<void> = Promise.resolve();

/**
 * Marks notifications read up to `createdAt`, exactly as the database wrote it, so anything newer
 * stays unread. If it fails they stay unread until next time.
 */
export function markReadUpTo(createdAt: string): Promise<void> {
  marking = markNotificationsRead(supabase(), createdAt).catch(() => undefined);
  return marking;
}

/** How many are unread, or null when we can't tell. Waits for any marking still being saved. */
export async function countUnread(): Promise<number | null> {
  await marking;
  return unreadNotificationCount(supabase()).catch(() => null);
}
