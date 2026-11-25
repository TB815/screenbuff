import { getFavorites } from "@screenbuff/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { FavoritesForm, type FavoritePick } from "./FavoritesForm";

export function generateMetadata(): Metadata {
  return { title: "Pick a few favorites" };
}

export default async function FavoritesPage() {
  const viewer = await loadViewer();
  if (!viewer) redirect("/sign-in");
  // Coming back from your profile's "Edit" link: start from what you picked before.
  const saved = await getFavorites(await createClient(), viewer.id);
  const initial: FavoritePick[] = [...saved.movie, ...saved.tv].map((t) => ({
    mediaType: t.media_type === "tv" ? "tv" : "movie",
    tmdbId: t.tmdb_id,
    titleId: t.id,
    name: t.name,
    posterPath: t.poster_path,
  }));
  // After setup, this page is only reached to edit favorites, so it goes back to the profile.
  const editing = !!viewer.onboarded_at && !!viewer.username;
  return <FavoritesForm initial={initial} doneHref={editing ? `/u/${viewer.username}` : null} />;
}
