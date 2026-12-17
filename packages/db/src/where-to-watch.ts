import type { ScreenbuffClient } from "./client";

/** One US where-to-watch row for a title. `mine`: streaming on one of your services. */
export type WhereToWatchRow = {
  providerId: number;
  providerName: string;
  kind: "stream" | "rent" | "buy";
  displayPriority: number;
  mine: boolean;
};

/** Service names for the "Where to watch" section, each list in TMDB's display order. */
export type WhereToWatchGroups = { mine: string[]; streaming: string[]; rentOrBuy: string[] };

/** A title's US where-to-watch rows (labels only; no links to the services). */
export async function getWhereToWatch(
  client: ScreenbuffClient,
  titleId: number,
): Promise<WhereToWatchRow[]> {
  const { data, error } = await client.rpc("where_to_watch", { p_title: titleId });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    providerId: r.provider_id,
    providerName: r.provider_name,
    kind: r.kind as WhereToWatchRow["kind"],
    displayPriority: r.display_priority,
    mine: r.mine,
  }));
}

/** Names in display order, each once (the same service can come under two ids or kinds). */
function names(rows: WhereToWatchRow[], skip: ReadonlySet<string> = new Set()): string[] {
  const sorted = [...rows].sort(
    (a, b) => a.displayPriority - b.displayPriority || a.providerName.localeCompare(b.providerName),
  );
  const seen = new Set(skip);
  const out: string[] = [];
  for (const r of sorted) {
    if (seen.has(r.providerName)) continue;
    seen.add(r.providerName);
    out.push(r.providerName);
  }
  return out;
}

/** Your services first, then other streaming, then rent or buy. */
export function whereToWatchGroups(rows: WhereToWatchRow[]): WhereToWatchGroups {
  const stream = rows.filter((r) => r.kind === "stream");
  const mine = names(stream.filter((r) => r.mine));
  return {
    mine,
    streaming: names(
      stream.filter((r) => !r.mine),
      new Set(mine),
    ),
    rentOrBuy: names(rows.filter((r) => r.kind !== "stream")),
  };
}
