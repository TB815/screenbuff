import "server-only";
import { getFollowState, getProfileByUsername, type FollowState, type Profile } from "@screenbuff/db";
import { cache } from "react";
import { decodeParam, loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";

export type ProfileAccess = {
  profile: Profile;
  username: string;
  viewer: Profile | null;
  followState: FollowState;
  /** Whether the viewer may see this person's activity (the database's can_see_user rule). */
  canSee: boolean;
};

/**
 * The profile at /u/[username] and how the viewer relates to it, or null when nobody has that
 * username. Cached per request, so generateMetadata and the page share one lookup.
 */
export const loadProfileAccess = cache(async (param: string): Promise<ProfileAccess | null> => {
  const client = await createClient();
  const profile = await getProfileByUsername(client, decodeParam(param));
  if (!profile?.username) return null;
  const viewer = await loadViewer().catch(() => null);
  const followState: FollowState = !viewer
    ? "none"
    : viewer.id === profile.id
      ? "self"
      : await getFollowState(client, profile.id);
  // Same rule as can_see_user() in the database, which (through RLS) is the real guard.
  const canSee = followState === "self" || followState === "accepted" || !profile.is_private;
  return { profile, username: profile.username, viewer, followState, canSee };
});
