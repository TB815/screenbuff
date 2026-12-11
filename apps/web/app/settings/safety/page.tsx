import { getCommentPermission, getMutedWords, listBlocked, listMuted } from "@screenbuff/db";
import type { Metadata } from "next";
import { createClient } from "../../../lib/supabase/server";
import { SafetySettingsView } from "./SafetySettingsView";

export function generateMetadata(): Metadata {
  return { title: "Blocking, muting and comments" };
}

// proxy.ts keeps signed-out visitors off /settings, so there is always someone signed in here.
export default async function SafetySettingsPage() {
  const client = await createClient();
  const [blocked, muted, words, permission] = await Promise.all([
    listBlocked(client),
    listMuted(client),
    getMutedWords(client),
    getCommentPermission(client),
  ]);
  return (
    <SafetySettingsView blocked={blocked} muted={muted} words={words} permission={permission} />
  );
}
