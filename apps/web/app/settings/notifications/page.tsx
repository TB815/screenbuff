import { getNotificationSettings } from "@screenbuff/db";
import type { Metadata } from "next";
import { createClient } from "../../../lib/supabase/server";
import { NotificationSettingsView } from "./NotificationSettingsView";

export function generateMetadata(): Metadata {
  return { title: "Notifications" };
}

// proxy.ts keeps signed-out visitors off /settings, so there is always someone signed in here.
export default async function NotificationSettingsPage() {
  const settings = await getNotificationSettings(await createClient());
  return <NotificationSettingsView initial={settings} />;
}
