import { getNotifications } from "@screenbuff/db";
import type { Metadata } from "next";
import { createClient } from "../../lib/supabase/server";
import { NotificationsView } from "./NotificationsView";

export function generateMetadata(): Metadata {
  return { title: "Notifications" };
}

// proxy.ts keeps signed-out visitors off /notifications, so there is always someone signed in here.
export default async function NotificationsPage() {
  return <NotificationsView initial={await getNotifications(await createClient())} />;
}
