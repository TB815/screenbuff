import { heldFormText, withMyHeldProfile } from "@screenbuff/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { ProfileForm } from "./ProfileForm";

export function generateMetadata(): Metadata {
  return { title: "Edit profile" };
}

export default async function EditProfilePage() {
  const viewer = await loadViewer();
  // proxy.ts already sends signed-out visitors to sign-in; this keeps the page safe on its own.
  if (!viewer) redirect("/sign-in");
  if (!viewer.username) redirect("/welcome/username");
  // If this fails the page fails too: a form that opened blank would erase what they wrote.
  const { held, ...profile } = await withMyHeldProfile(await createClient(), viewer);
  return (
    <ProfileForm
      displayName={heldFormText(profile.display_name, held.displayName)}
      bio={heldFormText(profile.bio, held.bio)}
      held={held}
      username={viewer.username}
      usernameChangedAt={viewer.username_changed_at}
    />
  );
}
