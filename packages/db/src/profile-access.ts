import { type MyProfile, withMyHeldProfile } from "./checks";
import type { ScreenbuffClient } from "./client";
import { isMissingFunction } from "./current-user";
import { getProfileByUsername, type Profile } from "./profile";
import { canSeeProfile, getFollowState, type FollowState } from "./social";

export type ProfileAccess = {
  /** On your own, a name or bio that is still being checked shows, and `held` says so. */
  profile: Profile & Partial<Pick<MyProfile, "held">>;
  username: string;
  followState: FollowState;
  /** Whether the viewer may see this person's activity (the database's can_see_user rule). */
  canSee: boolean;
  /** "blocked_by_me" shows an Unblock screen; "unavailable" shows "This account isn't available." */
  relationship: ProfileRelationship;
};

export type ProfileRelationship = "self" | "blocked_by_me" | "unavailable" | "ok";

async function getRelationship(
  client: ScreenbuffClient,
  username: string,
  viewerId: string | null,
  profileId: string,
): Promise<ProfileRelationship> {
  const { data, error } = await client.rpc("profile_relationship", { p_username: username });
  if (error) {
    // Remove after piece 5 is live: the website goes live a few minutes before the database update.
    // The old database knew no blocks or suspensions: a page was either yours or someone else's.
    if (isMissingFunction(error)) return viewerId === profileId ? "self" : "ok";
    throw error;
  }
  return data === "self" || data === "blocked_by_me" || data === "ok" ? data : "unavailable";
}

/**
 * Someone's profile and how the viewer relates to it, or null when nobody has that username.
 * `viewerId` is null when signed out.
 */
export async function getProfileAccess(
  client: ScreenbuffClient,
  username: string,
  viewerId: string | null,
): Promise<ProfileAccess | null> {
  const profile = await getProfileByUsername(client, username);
  if (!profile?.username) return null;
  const followState: FollowState = !viewerId
    ? "none"
    : viewerId === profile.id
      ? "self"
      : await getFollowState(client, profile.id);
  const relationship = await getRelationship(client, profile.username, viewerId, profile.id);
  return {
    profile:
      relationship === "self" ? await withMyHeldProfile(client, profile, { form: false }) : profile,
    username: profile.username,
    followState,
    canSee:
      (relationship === "self" || relationship === "ok") &&
      canSeeProfile(followState, profile.is_private),
    relationship,
  };
}
