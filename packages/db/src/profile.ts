import { isAuthSessionMissingError } from "@supabase/supabase-js";
import type { ScreenbuffClient } from "./client";
import type { Database } from "./database.types";
import { UsernameError, type UsernameReason } from "./username";

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

/**
 * The signed-in person's profile, or null when nobody is signed in.
 * Throws when we can't tell (no connection, server error), so callers never mistake
 * "couldn't check" for "signed out" or "has no username yet".
 */
export async function getMyProfile(client: ScreenbuffClient): Promise<Profile | null> {
  const { data: auth, error: authError } = await client.auth.getUser();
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

export async function claimUsername(client: ScreenbuffClient, desired: string): Promise<Profile> {
  const { data, error } = await client.rpc("claim_username", { desired });
  if (error) {
    const reason = reasonFromMessage(error.message);
    if (reason) throw new UsernameError(reason);
    throw error; // unknown errors (including not_authenticated) are not swallowed
  }
  return data;
}

export async function deleteMyAccount(client: ScreenbuffClient): Promise<void> {
  const { error } = await client.rpc("delete_my_account");
  if (error) throw error;
}

function reasonFromMessage(message: string): UsernameReason | null {
  if (message.includes("username_taken")) return "taken";
  if (message.includes("username_reserved")) return "reserved";
  // The client validates first, so the database only sees an invalid name if the rules drift;
  // "bad_characters" is the closest friendly message.
  if (message.includes("username_invalid")) return "bad_characters";
  return null;
}
