import { titlePath } from "@screenbuff/catalog";
import { getBestEpisodes } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { decodeParam, loadTitle } from "../../../../lib/loaders";
import {
  BEST_EPISODES_MIN_LISTS,
  bestEpisodesLd,
  bestEpisodesTitle,
  notFoundMetadata,
  previewMetadata,
  siteUrl,
} from "../../../../lib/seo";
import { createClient } from "../../../../lib/supabase/server";
import { JsonLd } from "../../../components/JsonLd";
import { Unavailable } from "../../../components/Unavailable";
import { BestEpisodesView } from "./BestEpisodesView";

type Props = { params: Promise<{ id: string }> };

const SHOWN = 10;

/** The show's best episodes, loaded once per request for the page and its tags. */
const loadRanking = cache(async (param: string) => {
  const loaded = await loadTitle("tv", param);
  if (loaded.status !== "ok") return loaded;
  const show = loaded.data;
  const episodes = await getBestEpisodes(await createClient(), show.id).then((rows) =>
    rows.slice(0, SHOWN),
  );
  const total = episodes[0]?.lists_total ?? 0;
  const ranked = total >= BEST_EPISODES_MIN_LISTS;
  return {
    status: "ok" as const,
    show,
    showPath: titlePath({ media_type: "tv", tmdb_id: show.tmdb_id, name: show.name }),
    total,
    ranked,
    episodes: ranked ? episodes : [],
  };
});

function headingFor(show: string, ranked: boolean, count: number): string {
  return ranked
    ? bestEpisodesTitle(Math.min(5, count), show)
    : `The best episodes of ${show}, ranked by fans`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ranking = await loadRanking(decodeParam((await params).id));
  if (ranking.status !== "ok") return notFoundMetadata();
  const { show, showPath, ranked, episodes } = ranking;
  return previewMetadata({
    title: headingFor(show.name, ranked, episodes.length),
    description: ranked
      ? `How fans rank the best episodes of ${show.name}, from ${ranking.total} Top 5 lists.`
      : `Fans are still picking the best episodes of ${show.name}.`,
    path: `${showPath}/best-episodes`,
    // Until enough people have picked, this page is thin: keep it out of search results.
    noindex: !ranked,
  });
}

/** /tv/{id}-{slug}/best-episodes: everyone's Top 5s for a show, added up. */
export default async function BestEpisodesPage({ params }: Props) {
  const { id } = await params;
  const ranking = await loadRanking(decodeParam(id));
  if (ranking.status === "not_found") notFound();
  if (ranking.status === "unavailable") return <Unavailable />;

  const { show, showPath, total, ranked, episodes } = ranking;
  // Only the id matters; an old or mistyped name in the address moves to the right one for good.
  if (`/tv/${decodeParam(id)}` !== showPath) permanentRedirect(`${showPath}/best-episodes`);

  const rows = episodes.map((e) => ({
    // Same wording as the show page (episodeCode in the UI package, which a server page can't import).
    code: `S${e.season_number} E${e.episode_number}`,
    name: e.name,
    share: Number(e.share),
    fans: Math.round((Number(e.share) / 100) * total),
  }));
  return (
    <>
      {ranked ? <JsonLd data={bestEpisodesLd(siteUrl(), show.name, showPath, rows)} /> : null}
      <BestEpisodesView
        show={show.name}
        showPath={showPath}
        heading={headingFor(show.name, ranked, rows.length)}
        total={total}
        episodes={ranked ? rows : null}
      />
    </>
  );
}
