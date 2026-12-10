import { listFollowers, listFollowing } from "@screenbuff/db";
import { notFound } from "next/navigation";
import { createClient } from "../../../lib/supabase/server";
import { loadProfileAccess } from "./access";
import { PeopleView } from "./PeopleView";

/** The shared loader for /u/[username]/followers and /u/[username]/following. */
export async function PeoplePage({
  param,
  kind,
}: {
  param: string;
  kind: "followers" | "following";
}) {
  const access = await loadProfileAccess(param);
  if (!access) notFound();
  const { profile, username, followState, canSee } = access;
  const list = kind === "followers" ? listFollowers : listFollowing;
  const initial = canSee ? await list(await createClient(), profile.id, 0) : null;
  return (
    <PeopleView
      userId={profile.id}
      username={username}
      kind={kind}
      initial={initial}
      canRemove={kind === "followers" && followState === "self"}
    />
  );
}
