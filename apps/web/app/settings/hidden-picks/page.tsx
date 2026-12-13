import { getHiddenPicks } from "@screenbuff/db";
import type { Metadata } from "next";
import { createClient } from "../../../lib/supabase/server";
import { HiddenPicksView } from "./HiddenPicksView";

export function generateMetadata(): Metadata {
  return { title: "Hidden from picks" };
}

// proxy.ts keeps signed-out visitors off /settings, so there is always someone signed in here.
export default async function HiddenPicksPage() {
  const hidden = await getHiddenPicks(await createClient());
  return <HiddenPicksView initial={hidden} />;
}
