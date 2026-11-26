import {
  getDiary,
  getFavorites,
  getProfileByUsername,
  getRecentReviews,
  type DiaryEntry,
} from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeParam, loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { DIARY_PAGE_SIZE, ProfileView } from "./ProfileView";

type Params = { params: Promise<{ username: string }>; searchParams: Promise<{ tab?: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${decodeParam(username)}` };
}

export default async function ProfilePage({ params, searchParams }: Params) {
  const [{ username }, { tab }] = await Promise.all([params, searchParams]);
  const client = await createClient();
  const profile = await getProfileByUsername(client, decodeParam(username));
  if (!profile?.username) notFound();

  const viewer = await loadViewer().catch(() => null);
  const isSelf = viewer?.id === profile.id;
  const person = {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    bio: profile.bio,
  };
  if (profile.is_private && !isSelf) {
    return <ProfileView person={person} isSelf={false} hidden />;
  }

  const diaryTab = tab === "diary";
  const [favorites, reviews, diary] = await Promise.all([
    diaryTab ? Promise.resolve(null) : getFavorites(client, profile.id),
    diaryTab ? Promise.resolve<DiaryEntry[]>([]) : getRecentReviews(client, profile.id),
    diaryTab
      ? getDiary(client, profile.id, { limit: DIARY_PAGE_SIZE })
      : Promise.resolve<DiaryEntry[]>([]),
  ]);
  return (
    <ProfileView
      person={person}
      isSelf={isSelf}
      tab={diaryTab ? "Diary" : "Profile"}
      favorites={favorites ?? { movie: [], tv: [] }}
      reviews={reviews}
      diary={diary}
    />
  );
}
