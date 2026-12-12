// Rows for the best-episodes page, from the database's best_episodes() answer.

export type RankedEpisode = {
  code: string;
  name: string;
  share: number;
  /** How many Top 5 lists pick it; null while the database predates the `fans` column. */
  fans: number | null;
};

type BestEpisodeRow = {
  season_number: number;
  episode_number: number;
  name: string;
  share: number | string;
  // Deploy-gap fallback (remove later): the website goes live about 10 minutes before the
  // database update that adds `fans`, so for a short while rows come without it.
  fans?: number | null;
};

/** "S2 E7", the same wording as the show page (episodeCode in the UI package). */
export function rankedRows(episodes: BestEpisodeRow[]): RankedEpisode[] {
  return episodes.map((e) => ({
    code: `S${e.season_number} E${e.episode_number}`,
    name: e.name,
    share: Number(e.share),
    fans: typeof e.fans === "number" && Number.isFinite(e.fans) ? e.fans : null,
  }));
}

/** "3 of 4 fans · 75% of Top 5s", or just "75% of Top 5s" when the fan count isn't known. */
export function rowDetail(row: RankedEpisode, total: number): string {
  const share = `${row.share}% of Top 5s`;
  if (row.fans === null) return share;
  return `${row.fans.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} fans · ${share}`;
}
