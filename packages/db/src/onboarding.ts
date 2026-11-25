import type { ScreenbuffClient } from "./client";

/** Replaces the signed-in person's streaming services. */
export async function setStreamingServices(
  client: ScreenbuffClient,
  providerIds: readonly number[],
): Promise<void> {
  const { error } = await client.rpc("set_streaming_services", {
    p_provider_ids: [...providerIds],
  });
  if (error) throw error;
}

/** Provider ids the signed-in person has picked. */
export async function getMyStreamingServices(client: ScreenbuffClient): Promise<number[]> {
  const { data, error } = await client.from("user_streaming_services").select("provider_id");
  if (error) throw error;
  return data.map((r) => r.provider_id);
}

/** Marks setup as finished (sets profiles.onboarded_at). */
export async function completeOnboarding(client: ScreenbuffClient): Promise<void> {
  const { error } = await client.rpc("complete_onboarding");
  if (error) throw error;
}

async function currentUserId(client: ScreenbuffClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("not_authenticated");
  return data.user.id;
}

/** Checks an episode off (or back on) in the person's private progress tracking. */
export async function toggleEpisodeWatched(
  client: ScreenbuffClient,
  episodeId: number,
  watched: boolean,
): Promise<void> {
  const userId = await currentUserId(client);
  if (watched) {
    const { error } = await client
      .from("episode_watches")
      .upsert({ user_id: userId, episode_id: episodeId }, { ignoreDuplicates: true });
    if (error) throw error;
  } else {
    const { error } = await client
      .from("episode_watches")
      .delete()
      .eq("user_id", userId)
      .eq("episode_id", episodeId);
    if (error) throw error;
  }
}

/** Episode ids of this show the signed-in person has checked off. */
export async function getMyEpisodeWatches(
  client: ScreenbuffClient,
  titleId: number,
): Promise<Set<number>> {
  const { data, error } = await client
    .from("episode_watches")
    .select("episode_id, episodes!inner(title_id)")
    .eq("episodes.title_id", titleId);
  if (error) throw error;
  return new Set(data.map((r) => r.episode_id));
}
