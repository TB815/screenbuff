import type { ScreenbuffClient } from "./client";

/**
 * Signs out on every device. If the server can't be reached (or says no), supabase-js keeps
 * the session, so we fall back to signing out just this device: that clears the saved
 * session without the network, and the person always ends up signed out here.
 * Never throws.
 */
export async function signOut(client: ScreenbuffClient): Promise<void> {
  try {
    const { error } = await client.auth.signOut();
    if (!error) return;
  } catch {
    // Same as an error answer: fall through to this device only.
  }
  try {
    await client.auth.signOut({ scope: "local" });
  } catch {
    // The local sign-out removes the saved session before it talks to the server, so
    // there is nothing left to do here.
  }
}
