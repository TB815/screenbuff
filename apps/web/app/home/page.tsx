import { getMyProfile } from "@screenbuff/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { HomeView } from "./HomeView";

export function generateMetadata(): Metadata {
  return { title: "Home" };
}

export default async function HomePage() {
  const profile = await getMyProfile(await createClient());
  // proxy.ts already does this; checking here too means Home never renders without a username.
  if (!profile) redirect("/sign-in");
  if (!profile.username) redirect("/welcome/username");
  return <HomeView username={profile.username} />;
}
