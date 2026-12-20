import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";
import { kickChecks } from "./checks";
import type { ScreenbuffClient } from "./client";
import type { Database } from "./database.types";
import type { ProfileDetails } from "./profile-edit";
import { currentUserId } from "./current-user";
import { failSafety, safetyErrorFrom } from "./safety";
import { UsernameError, type UsernameReason } from "./username";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

/**
 * The signed-in person's profile, or null when nobody is signed in.
 * Throws when we can't tell (no connection, server error), so callers never mistake
 * "couldn't check" for "signed out" or "has no username yet".
 */
export async function getMyProfile(client: ScreenbuffClient): Promise<Profile | null> {
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError && isGoneError(authError)) {
    // The account (or this sign-in) no longer exists, e.g. it was deleted on another
    // device. That's "signed out", not "can't connect". Clear the saved session too, so
    // the app's gate sees it end and goes to sign-in.
    await client.auth.signOut({ scope: "local" }).catch(() => undefined);
    return null;
  }
  if (authError && !isAuthSessionMissingError(authError)) throw authError;
  if (!auth.user) return null;
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Anyone's profile by username (any capitalisation), or null when nobody has it. */
export async function getProfileByUsername(
  client: ScreenbuffClient,
  username: string,
): Promise<Profile | null> {
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("username", username.toLowerCase())
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function claimUsername(client: ScreenbuffClient, desired: string): Promise<Profile> {
  const { data, error } = await client.rpc("claim_username", { desired });
  if (error) {
    const reason = reasonFromMessage(error.message);
    if (reason) throw new UsernameError(reason);
    throw error; // unknown errors (including not_authenticated) are not swallowed
  }
  kickChecks(client);
  return data;
}

/**
 * Saves the signed-in person's display name and bio. Leave out the ones that didn't change: words
 * that are waiting to be checked then stay as they are. Limits and link rules throw a SafetyError.
 */
export async function updateProfileDetails(
  client: ScreenbuffClient,
  details: Partial<ProfileDetails>,
): Promise<void> {
  if (details.display_name === undefined && details.bio === undefined) return;
  const id = await currentUserId(client);
  const { error } = await client
    .from("profiles")
    .update({ display_name: details.display_name, bio: details.bio })
    .eq("id", id);
  if (error) failSafety(error);
  if (details.display_name || details.bio) kickChecks(client);
}

/**
 * Changes the signed-in person's username (claim_username enforces the 30-day rule). Throws a
 * UsernameError for taken/reserved/cooldown and a SafetyError for limited or suspended accounts.
 */
export async function changeUsername(client: ScreenbuffClient, desired: string): Promise<Profile> {
  const { data, error } = await client.rpc("claim_username", { desired });
  if (error) {
    const reason = reasonFromMessage(error.message);
    if (reason) throw new UsernameError(reason);
    const safety = safetyErrorFrom(error);
    if (safety) throw safety;
    throw error;
  }
  kickChecks(client);
  return data;
}

/** The current username behind a recently changed one, or null. */
export async function usernameRedirect(
  client: ScreenbuffClient,
  name: string,
): Promise<string | null> {
  const { data, error } = await client.rpc("username_redirect", { p_name: name });
  if (error) throw error;
  return data ?? null;
}

/** The account still has a membership that could charge the person. */
export class ActiveMembershipError extends Error {
  constructor() {
    super("active_membership");
    this.name = "ActiveMembershipError";
  }
}

/**
 * Deletes the signed-in person's account. Throws an ActiveMembershipError while a membership is
 * running: call cancelAllMemberships first (this never cancels one by itself).
 */
export async function deleteMyAccount(client: ScreenbuffClient): Promise<void> {
  const { error } = await client.rpc("delete_my_account");
  if (!error) return;
  throw error.message.includes("active_membership") ? new ActiveMembershipError() : error;
}

// Supabase answers these when the user or session behind the sign-in has been removed.
function isGoneError(error: unknown): boolean {
  return (
    isAuthApiError(error) && (error.code === "user_not_found" || error.code === "session_not_found")
  );
}

function reasonFromMessage(message: string): UsernameReason | null {
  if (message.includes("username_taken")) return "taken";
  if (message.includes("username_reserved")) return "reserved";
  if (message.includes("username_cooldown")) return "cooldown";
  // The client validates first, so the database only sees an invalid name if the rules drift;
  // "bad_characters" is the closest friendly message.
  if (message.includes("username_invalid")) return "bad_characters";
  return null;
}
