import { listFollowRequests } from "@screenbuff/db";
import type { Metadata } from "next";
import { createClient } from "../../../lib/supabase/server";
import { RequestsView } from "./RequestsView";

export function generateMetadata(): Metadata {
  return { title: "Follow requests" };
}

// proxy.ts keeps signed-out visitors off /settings, so there is always someone signed in here.
export default async function RequestsPage() {
  const requests = await listFollowRequests(await createClient());
  return <RequestsView initial={requests} />;
}
