// Server side of /movie/[id] and /tv/[id]: load the title, fix the URL, fetch what the page shows.
import { titlePath } from "@screenbuff/catalog";
import {
  getBestEpisodes,
  getMoreLikeThis,
  getWhereToWatch,
  getMyEpisodeWatches,
  getMyLogsForTitle,
  getRatingSummary,
  getTitleReviews,
  getTop5,
  isOnWatchlist,
  myWaitingReviews,
  type BestEpisode,
  type Log,
  type TitleCard,
  type WhereToWatchRow,
  type Top5Row,
  yearOf,
} from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { decodeParam, loadTitle, loadViewer } from "../../lib/loaders";
import { notFoundMetadata, previewMetadata, siteUrl, titleLd, titlePreview } from "../../lib/seo";
import { createClient } from "../../lib/supabase/server";
import { JsonLd } from "./JsonLd";
import { TitlePage } from "./TitlePage";
import { Unavailable } from "./Unavailable";

type MediaType = "movie" | "tv";

export async function titleMetadata(mediaType: MediaType, param: string): Promise<Metadata> {
  const loaded = await loadTitle(mediaType, param);
  if (loaded.status !== "ok") return notFoundMetadata();
  return previewMetadata(titlePreview(loaded.data, yearOf(loaded.data.release_date)));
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
  const [rating, reviews, bestEpisodes, myLogs, moreLikeThis, whereToWatch] = await Promise.all([
    getRatingSummary(client, title.id),
    getTitleReviews(client, title.id),
    mediaType === "tv" ? getBestEpisodes(client, title.id) : Promise.resolve<BestEpisode[]>([]),
    viewer ? getMyLogsForTitle(client, title.id) : Promise.resolve<Log[]>([]),
    // Similar titles are extra: failing leaves the row off.
    getMoreLikeThis(client, title.id).catch((): TitleCard[] => []),
    // Where to watch is extra too: failing shows "Not streaming right now." rather than an error.
    getWhereToWatch(client, title.id).catch((): WhereToWatchRow[] => []),
  ]);
  const showLog = myLogs.find((log) => log.kind === "show");
  const [myTop5, watched, onWatchlist] = await Promise.all([
    showLog ? getTop5(client, showLog.id) : Promise.resolve<Top5Row[]>([]),
    viewer && mediaType === "tv"
      ? getMyEpisodeWatches(client, title.id)
      : Promise.resolve(new Set<number>()),
    viewer ? isOnWatchlist(client, title.id) : Promise.resolve(false),
  ]);

  return (
    <>
      <JsonLd data={titleLd(siteUrl(), title, rating)} />
      <TitlePage
        title={title}
        rating={rating}
        reviews={reviews}
        waitingReviews={viewer ? myWaitingReviews(myLogs, viewer) : []}
        bestEpisodes={bestEpisodes}
        viewerId={viewer?.id ?? null}
        myLogs={myLogs}
        myTop5={myTop5}
        watchedEpisodeIds={[...watched]}
        onWatchlist={onWatchlist}
        moreLikeThis={moreLikeThis}
        whereToWatch={whereToWatch}
      />
    </>
  );
}
