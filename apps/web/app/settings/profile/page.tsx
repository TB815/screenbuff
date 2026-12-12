import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadViewer } from "../../../lib/loaders";
import { ProfileForm } from "./ProfileForm";

export function generateMetadata(): Metadata {
  return { title: "Edit profile" };
}

export default async function EditProfilePage() {
  const viewer = await loadViewer();
  // proxy.ts already sends signed-out visitors to sign-in; this keeps the page safe on its own.
  if (!viewer) redirect("/sign-in");
  if (!viewer.username) redirect("/welcome/username");
  return (
    <ProfileForm
      displayName={viewer.display_name ?? ""}
      bio={viewer.bio ?? ""}
      username={viewer.username}
      usernameChangedAt={viewer.username_changed_at}
    />
  );
}
