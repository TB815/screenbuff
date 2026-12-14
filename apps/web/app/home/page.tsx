import {
  getCatalogList,
  getDiary,
  getFeed,
  getMyPicks,
  getNotices,
  withoutSpoilers,
} from "@screenbuff/db";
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
  // One section failing leaves the others on the page. If none load, it's an error.
  let anyLoaded = false;
  let mainFailed = false; // the catalog rows or the diary
  async function section<T, F>(load: Promise<T>, fallback: F, main = true): Promise<T | F> {
    try {
      const loaded = await load;
      anyLoaded = true;
      return loaded;
    } catch (error) {
      if (main) mainFailed = true;
      console.error("A Home section failed to load", error);
      return fallback;
    }
  }
  const [rows, recent, feed, notices, picks] = await Promise.all([
    Promise.all(
      ROWS.map(async (row): Promise<HomeRow> => ({
        ...row,
        titles: await section(getCatalogList(client, row.key), []),
      })),
    ),
    section(getDiary(client, profile.id, { limit: 5 }), []),
    section(getFeed(client), null, false),
    section(getNotices(client), [], false),
    // Failing hides only the picks row.
    section(getMyPicks(client, "home"), null, false),
  ]);
  if (!anyLoaded) throw new Error("home_unavailable");
  return (
    <HomeView
      username={profile.username}
      rows={rows}
      recent={recent}
      failed={mainFailed}
      feed={feed?.map(withoutSpoilers) ?? null}
      notices={notices.filter((n) => !n.seen)}
      picks={picks}
    />
  );
}
