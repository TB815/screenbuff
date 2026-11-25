import { getCatalogList, getDiary } from "@screenbuff/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadViewer } from "../../lib/loaders";
import { createClient } from "../../lib/supabase/server";
import { HomeView, type HomeRow } from "./HomeView";

export function generateMetadata(): Metadata {
  return { title: "Home" };
}

// The curated lists the nightly refresh keeps, in the order Home shows them.
const ROWS: { key: string; title: string }[] = [
  { key: "trending_week", title: "Trending this week" },
  { key: "now_playing", title: "New in theaters" },
  { key: "on_the_air", title: "New episodes" },
  { key: "upcoming", title: "Coming soon" },
];

export default async function HomePage() {
  const profile = await loadViewer();
  // proxy.ts already does this; checking here too means Home never renders without a username.
  if (!profile) redirect("/sign-in");
  if (!profile.username) redirect("/welcome/username");

  const client = await createClient();
  const [rows, recent] = await Promise.all([
    Promise.all(
      ROWS.map(async (row): Promise<HomeRow> => ({
        ...row,
        titles: await getCatalogList(client, row.key),
      })),
    ),
    getDiary(client, profile.id, { limit: 5 }),
  ]);
  return <HomeView username={profile.username} rows={rows} recent={recent} />;
}
