import { getMyPicks, picksLimit, type PicksResult } from "@screenbuff/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadViewer } from "../../lib/loaders";
import { createClient } from "../../lib/supabase/server";
import { ForYouView } from "./ForYouView";

export function generateMetadata(): Metadata {
  return { title: "Something different" };
}

/** /for-you: the bold picks. Signed in only (proxy.ts sends everyone else to sign-in). */
export default async function ForYouPage() {
  const viewer = await loadViewer();
  if (!viewer) redirect("/sign-in");
  if (!viewer.username) redirect("/welcome/username");

  let picks: PicksResult | null = null;
  try {
    picks = await getMyPicks(await createClient(), "bold", picksLimit("bold"));
  } catch (error) {
    console.error("The bold picks failed to load", error);
  }
  return <ForYouView initial={picks} />;
}
