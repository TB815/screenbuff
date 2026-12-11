import { getQueue, getRecent, isStaff } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { AdminView } from "./AdminView";

export function generateMetadata(): Metadata {
  return { title: "Moderation" };
}

/** /admin: the moderation queue and Recent actions. Staff only; everyone else gets the not-found page. */
export default async function AdminPage() {
  const client = await createClient();
  if (!(await isStaff(client).catch(() => false))) notFound();
  const [queue, recent] = await Promise.all([getQueue(client), getRecent(client)]);
  return <AdminView queue={queue} recent={recent} />;
}
