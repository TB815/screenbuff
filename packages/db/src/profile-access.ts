import type { ScreenbuffClient } from "./client";
import { getProfileByUsername, type Profile } from "./profile";
import { canSeeProfile, getFollowState, type FollowState } from "./social";

export type ProfileAccess = {
  profile: Profile;
  username: string;
  followState: FollowState;
  /** Whether the viewer may see this person's activity (the database's can_see_user rule). */
  canSee: boolean;
  /** "blocked_by_me" shows an Unblock screen; "unavailable" shows "This account isn't available." */
  relationship: ProfileRelationship;
};

export type ProfileRelationship = "self" | "blocked_by_me" | "unavailable" | "ok";

// Remove after piece 5 is live: for the few minutes between Vercel deploying this code and the
// database update (deploy-db) landing, the old database has no profile_relationship function.
// Postgres says 42883 (undefined function); PostgREST says PGRST202 (not in the schema cache).
function isMissingFunction(error: { code?: string }): boolean {
  return error.code === "PGRST202" || error.code === "42883";
}

async function getRelationship(
  client: ScreenbuffClient,
  username: string,
  viewerId: string | null,
  profileId: string,
): Promise<ProfileRelationship> {
  const { data, error } = await client.rpc("profile_relationship", { p_username: username });
  if (error) {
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
    profile,
    username: profile.username,
    followState,
    canSee:
      (relationship === "self" || relationship === "ok") &&
      canSeeProfile(followState, profile.is_private),
    relationship,
  };
}
