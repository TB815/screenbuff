// Server side of /movie/[id] and /tv/[id]: load the title, fix the URL, fetch what the page shows.
import { titlePath } from "@screenbuff/catalog";
import { APP_NAME } from "@screenbuff/config";
import {
  getBestEpisodes,
  getMyEpisodeWatches,
  getMyLogsForTitle,
  getRatingSummary,
  getTitleReviews,
  getTop5,
  type BestEpisode,
  type Log,
  type Top5Row,
} from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { yearOf } from "../../lib/format";
import { decodeParam, loadTitle, loadViewer } from "../../lib/loaders";
import { createClient } from "../../lib/supabase/server";
import { TitlePage } from "./TitlePage";
import { Unavailable } from "./Unavailable";

type MediaType = "movie" | "tv";

export async function titleMetadata(mediaType: MediaType, param: string): Promise<Metadata> {
  const loaded = await loadTitle(mediaType, param);
  if (loaded.status !== "ok") return { title: "Not found" };
  const { name, release_date, overview } = loaded.data;
  const year = yearOf(release_date);
  return {
    title: { absolute: `${year ? `${name} (${year})` : name} · ${APP_NAME}` },
    description: overview ?? undefined,
  };
}

export async function TitleRoute({ mediaType, param }: { mediaType: MediaType; param: string }) {
  const loaded = await loadTitle(mediaType, param);
  if (loaded.status === "not_found") notFound();
  if (loaded.status === "unavailable") return <Unavailable />;

  const title = loaded.data;
  const canonical = titlePath({ media_type: mediaType, tmdb_id: title.tmdb_id, name: title.name });
  // Only the id matters; an old or mistyped name in the URL moves to the right one for good.
  if (`/${mediaType}/${decodeParam(param)}` !== canonical) permanentRedirect(canonical);

  const client = await createClient();
  const viewer = await loadViewer().catch(() => null);
  const [rating, reviews, bestEpisodes, myLogs] = await Promise.all([
    getRatingSummary(client, title.id),
    getTitleReviews(client, title.id),
    mediaType === "tv" ? getBestEpisodes(client, title.id) : Promise.resolve<BestEpisode[]>([]),
    viewer ? getMyLogsForTitle(client, title.id) : Promise.resolve<Log[]>([]),
  ]);
  const showLog = myLogs.find((log) => log.kind === "show");
  const [myTop5, watched] = await Promise.all([
    showLog ? getTop5(client, showLog.id) : Promise.resolve<Top5Row[]>([]),
    viewer && mediaType === "tv"
      ? getMyEpisodeWatches(client, title.id)
      : Promise.resolve(new Set<number>()),
  ]);

  return (
    <TitlePage
      title={title}
      rating={rating}
      reviews={reviews}
      bestEpisodes={bestEpisodes}
      viewerId={viewer?.id ?? null}
      myLogs={myLogs}
      myTop5={myTop5}
      watchedEpisodeIds={[...watched]}
    />
  );
}
