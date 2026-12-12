import type { ScreenbuffClient } from "@screenbuff/db";

/**
 * Whether this person's account is private. Profile rows are readable by anyone, so this works
 * signed out too. When we can't tell, treat it as private: the safe answer for search engines.
 */
export async function ownerIsPrivate(client: ScreenbuffClient, userId: string): Promise<boolean> {
  const { data } = await client.from("profiles").select("is_private").eq("id", userId).maybeSingle();
  return data?.is_private ?? true;
}
