import type { ScreenbuffClient } from "./client";
import { getProfileByUsername, type Profile } from "./profile";
import { canSeeProfile, getFollowState, type FollowState } from "./social";

export type ProfileAccess = {
  profile: Profile;
  username: string;
  followState: FollowState;
  /** Whether the viewer may see this person's activity (the database's can_see_user rule). */
  canSee: boolean;
};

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
  return {
    profile,
    username: profile.username,
    followState,
    canSee: canSeeProfile(followState, profile.is_private),
  };
}
