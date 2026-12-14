import type { ScreenbuffClient } from "./client";
import type { TitleCard } from "./logs";
import { COUNTRY_NAMES, LANGUAGE_NAMES } from "./recs-names";

export type PickRowKind = "safe" | "bold" | "popular";

export type PickWatch = { providerName: string; kind: "stream" | "rent" | "buy"; mine: boolean };

/** One recommended title, with why it was picked and where to watch it. */
export type RecPick = {
  title: TitleCard;
  anchor: { id: number; name: string; mediaType: string; tmdbId: number } | null;
  reasonKind: "because" | "feeling" | "difference" | "popular";
  feeling: string | null;
  /** Codes such as "media:movie", "country:KR", "decade:1990", "language:ko", "genre". */
  differences: string[];
  watch: PickWatch | null;
};

export type PicksResult = { row: PickRowKind; needsBuild: boolean; picks: RecPick[] };

export type HiddenPick = {
  title: TitleCard;
  mark: "not_interested" | "already_seen";
  createdAt: string;
};

export type RecsCounts = {
  shown: number;
  tapped: number;
  not_interested: number;
  already_seen: number;
  wins: number;
  misses: number;
  still_open: number;
};
type RecsWindows = { "30": RecsCounts; "90": RecsCounts };
export type RecsStats = { safe: RecsWindows; bold: RecsWindows };

type RawPick = {
  title_id: number;
  media_type: string;
  tmdb_id: number;
  name: string;
  slug: string;
  poster_path: string | null;
  release_date: string | null;
  anchor: { title_id: number; name: string; media_type: string; tmdb_id: number } | null;
  reason_kind: RecPick["reasonKind"];
  feeling: string | null;
  differences: string[] | null;
  watch: { provider_name: string; kind: PickWatch["kind"]; mine: boolean } | null;
};

type RawCard = {
  title_id: number;
  media_type: string;
  tmdb_id: number;
  name: string;
  slug: string;
  poster_path: string | null;
  release_date: string | null;
};

function toCard(r: RawCard): TitleCard {
  return {
    id: r.title_id,
    media_type: r.media_type,
    tmdb_id: r.tmdb_id,
    name: r.name,
    slug: r.slug,
    poster_path: r.poster_path,
    release_date: r.release_date,
  };
}

function toPick(r: RawPick): RecPick {
  return {
    title: toCard(r),
    anchor: r.anchor
      ? {
          id: r.anchor.title_id,
          name: r.anchor.name,
          mediaType: r.anchor.media_type,
          tmdbId: r.anchor.tmdb_id,
        }
      : null,
    reasonKind: r.reason_kind,
    feeling: r.feeling,
    differences: r.differences ?? [],
    watch: r.watch
      ? { providerName: r.watch.provider_name, kind: r.watch.kind, mine: r.watch.mine }
      : null,
  };
}

/** How many picks each page asks for: Home's row shows the default 10, the bold page all 20 built. */
export function picksLimit(row: "home" | "bold"): number | undefined {
  return row === "bold" ? 20 : undefined;
}

/** The signed-in person's picks. "home" is the safe row (popular titles when there are no personal picks). */
export async function getMyPicks(
  client: ScreenbuffClient,
  row: "home" | "bold",
  limit?: number,
): Promise<PicksResult> {
  const args = limit === undefined ? { p_row: row } : { p_row: row, p_limit: limit };
  const { data, error } = await client.rpc("get_my_picks", args);
  if (error) throw error;
  const d = data as unknown as { row: PickRowKind; needs_build: boolean | null; picks: RawPick[] };
  return { row: d.row, needsBuild: d.needs_build === true, picks: d.picks.map(toPick) };
}

export async function markPick(
  client: ScreenbuffClient,
  titleId: number,
  mark: "not_interested" | "already_seen",
): Promise<void> {
  const { error } = await client.rpc("mark_pick", { p_title: titleId, p_mark: mark });
  if (error) throw error;
}

export async function unmarkPick(client: ScreenbuffClient, titleId: number): Promise<void> {
  const { error } = await client.rpc("unmark_pick", { p_title: titleId });
  if (error) throw error;
}

/** Titles the person marked Not interested or Already seen, newest first. */
export async function getHiddenPicks(client: ScreenbuffClient): Promise<HiddenPick[]> {
  const { data, error } = await client.rpc("my_hidden_picks");
  if (error) throw error;
  return (data as unknown as (RawCard & { mark: HiddenPick["mark"]; created_at: string })[]).map(
    (r) => ({ title: toCard(r), mark: r.mark, createdAt: r.created_at }),
  );
}

/** Records that a pick was opened. Popular titles are not picks, so they are not recorded. Never throws. */
export async function tapPick(
  client: ScreenbuffClient,
  titleId: number,
  row: PickRowKind,
): Promise<void> {
  if (row === "popular") return;
  try {
    await client.rpc("tap_pick", { p_title: titleId, p_row: row });
  } catch {
    // A missed tap only means the pick is not kept three extra days.
  }
}

export async function getMoreLikeThis(
  client: ScreenbuffClient,
  titleId: number,
): Promise<TitleCard[]> {
  const { data, error } = await client.rpc("more_like_this", { p_title: titleId });
  if (error) throw error;
  return (data as unknown as RawCard[]).map(toCard);
}

/** Staff only. Totals for the safe and bold rows over 30 and 90 days. */
export async function getRecsStats(client: ScreenbuffClient): Promise<RecsStats> {
  const { data, error } = await client.rpc("recs_stats");
  if (error) throw error;
  return data as unknown as RecsStats;
}

/**
 * Asks the `recs` function to build this person's picks now. Never throws:
 * "built" (new picks saved), "recent" (built moments ago, nothing to do), or "failed".
 */
export async function kickPicks(client: ScreenbuffClient): Promise<"built" | "recent" | "failed"> {
  try {
    const { data, error } = await client.functions.invoke("recs", { body: {} });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      return status === 429 ? "recent" : "failed";
    }
    const state = (data as { state?: string } | null)?.state;
    if (state === "built") return "built";
    if (state === "recent") return "recent";
    return "failed";
  } catch {
    return "failed";
  }
}

function differencePhrase(code: string): string | null {
  if (code === "media:movie") return "as a film";
  if (code === "media:tv") return "as a series";
  if (code === "genre") return "in a different genre";
  const [kind, value = ""] = code.split(":");
  if (kind === "decade" && /^\d{4}$/.test(value)) return `from the ${value}s`;
  if (kind === "country") {
    const name = COUNTRY_NAMES[value];
    return name ? `from ${name}` : null;
  }
  if (kind === "language") {
    const name = LANGUAGE_NAMES[value];
    return name ? `in ${name}` : null;
  }
  return null;
}

/** The one line under a pick saying why it is there. */
export function pickReason(pick: RecPick): string {
  if (pick.reasonKind === "popular" || !pick.anchor) return "Popular right now";
  const anchor = pick.anchor.name;
  const because = `Because you loved ${anchor}`;
  if (pick.reasonKind === "because") return because;
  const phrases = pick.differences.map(differencePhrase).filter((p): p is string => p !== null);
  if (phrases.length === 0) return because;
  const difference = phrases.join(" and ");
  if (pick.reasonKind === "feeling") {
    return pick.feeling ? `Same ${pick.feeling} as ${anchor}, ${difference}` : because;
  }
  return `Like ${anchor}, but ${difference}`;
}

/** Where to watch a pick: "On Netflix", "Rent on Apple TV", "Buy on …", or "Not streaming". */
export function watchLabel(watch: RecPick["watch"]): string {
  if (!watch) return "Not streaming";
  if (watch.kind === "rent") return `Rent on ${watch.providerName}`;
  if (watch.kind === "buy") return `Buy on ${watch.providerName}`;
  return `On ${watch.providerName}`;
}

/** Share of decided picks that were wins, as a whole percent. "—" while nothing is decided. */
export function winRateText(s: { wins: number; misses: number }): string {
  const decided = s.wins + s.misses;
  if (decided === 0) return "—";
  return `${Math.round((s.wins / decided) * 100)}%`;
}
