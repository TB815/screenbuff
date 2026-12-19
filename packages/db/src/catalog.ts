import type {
  CatalogRequest,
  EnsurePersonResponse,
  EnsureTitleResponse,
  SearchResult,
} from "@screenbuff/catalog";
import type { ScreenbuffClient } from "./client";
import { supporterIds } from "./supporter-badges";
import type { Database } from "./database.types";
import { TITLE_CARD_COLUMNS, type TitleCard } from "./logs";

type Tables = Database["public"]["Tables"];
type Fns = Database["public"]["Functions"];

export type { SearchResult, EnsureTitleResponse, EnsurePersonResponse };
export type EnsureResult = EnsureTitleResponse;
export type TitleRow = Tables["titles"]["Row"];
export type PersonRow = Tables["people"]["Row"];
export type EpisodeRow = Tables["episodes"]["Row"];
export type SeasonRow = Tables["seasons"]["Row"];
export type PersonCard = Pick<PersonRow, "id" | "tmdb_id" | "name" | "slug" | "profile_path">;
export type CreditWithPerson = Pick<
  Tables["credits"]["Row"],
  "kind" | "role" | "department" | "sort_order"
> & { person: PersonCard };
export type SeasonWithEpisodes = SeasonRow & { episodes: EpisodeRow[] };

/** A title with its cast and crew (joined to people) and, for TV, seasons with episodes. */
export type TitleDetail = TitleRow & {
  credits: CreditWithPerson[];
  seasons: SeasonWithEpisodes[];
};

export type PersonCredit = Pick<
  Tables["credits"]["Row"],
  "kind" | "role" | "department" | "sort_order"
> & { title: TitleCard };

/** A person's page: details plus credits grouped by what they did, newest first. */
export type PersonPage = PersonRow & {
  credits: {
    acting: PersonCredit[];
    directing: PersonCredit[];
    writing: PersonCredit[];
    other: PersonCredit[];
  };
};

export type RatingSummary = Fns["title_rating_summary"]["Returns"][number];
export type TitleReview = Fns["title_reviews"]["Returns"][number] & {
  /** The author is a supporter: show their badge. */
  supporter: boolean;
};
export type BestEpisode = Fns["best_episodes"]["Returns"][number];
export type StreamingProvider = Tables["streaming_providers"]["Row"];

export const REVIEWS_PAGE_SIZE = 20;

async function callCatalog<T>(client: ScreenbuffClient, body: CatalogRequest): Promise<T> {
  const { data, error } = await client.functions.invoke("catalog", { body });
  if (error) throw error;
  return data as T;
}

export async function searchCatalog(client: ScreenbuffClient, q: string): Promise<SearchResult[]> {
  const { results } = await callCatalog<{ results: SearchResult[] }>(client, {
    action: "search",
    q,
  });
  return results;
}

/** Makes sure the title is stored (fetching it from TMDB if needed) and returns its id. */
export function ensureTitle(
  client: ScreenbuffClient,
  mediaType: "movie" | "tv",
  tmdbId: number,
): Promise<EnsureResult> {
  return callCatalog<EnsureResult>(client, {
    action: "ensure_title",
    media_type: mediaType,
    tmdb_id: tmdbId,
  });
}

export function ensurePerson(
  client: ScreenbuffClient,
  tmdbId: number,
): Promise<EnsurePersonResponse> {
  return callCatalog<EnsurePersonResponse>(client, { action: "ensure_person", tmdb_id: tmdbId });
}

const PERSON_CARD_COLUMNS = "id, tmdb_id, name, slug, profile_path";

/**
 * One request: the title, its cast/crew with people, and seasons with their (non-removed) episodes.
 * Only the title's own credit list (source 'title'): the extra credits person pages store
 * (source 'person') would otherwise push past the title's top-30 cast and fixed crew set.
 */
export async function getTitle(
  client: ScreenbuffClient,
  mediaType: "movie" | "tv",
  tmdbId: number,
): Promise<TitleDetail | null> {
  const { data, error } = await client
    .from("titles")
    .select(
      `*, credits(kind, role, department, sort_order, person:people!inner(${PERSON_CARD_COLUMNS})),
       seasons(*, episodes(*))`,
    )
    .eq("media_type", mediaType)
    .eq("tmdb_id", tmdbId)
    .eq("credits.source", "title")
    .is("seasons.episodes.removed_at", null)
    .order("sort_order", { referencedTable: "credits", nullsFirst: false })
    .order("season_number", { referencedTable: "seasons" })
    .order("episode_number", { referencedTable: "seasons.episodes" })
    .maybeSingle();
  if (error) throw error;
  return data as unknown as TitleDetail | null;
}

const GROUP_ORDER = ["acting", "directing", "writing", "other"] as const;

function groupFor(credit: Pick<PersonCredit, "kind" | "department">): (typeof GROUP_ORDER)[number] {
  if (credit.kind === "cast") return "acting";
  if (credit.department === "Directing") return "directing";
  if (credit.department === "Writing") return "writing";
  return "other";
}

/**
 * A person's credits come from two places: title pages (source 'title') and their own person
 * page (source 'person'), and often both stored the same one. Shows each (title, kind, role)
 * once, keeping the title page's copy, in first-seen order.
 */
export function dedupePersonCredits(
  credits: readonly (PersonCredit & { source: string })[],
): PersonCredit[] {
  const byKey = new Map<string, PersonCredit & { source: string }>();
  for (const credit of credits) {
    const key = `${credit.title.id}|${credit.kind}|${credit.role}`;
    const seen = byKey.get(key);
    if (!seen || (seen.source !== "title" && credit.source === "title")) byKey.set(key, credit);
  }
  return [...byKey.values()].map((credit) => {
    const copy: PersonCredit & { source?: string } = { ...credit };
    delete copy.source;
    return copy;
  });
}

export async function getPerson(
  client: ScreenbuffClient,
  tmdbId: number,
): Promise<PersonPage | null> {
  const { data, error } = await client
    .from("people")
    .select(
      `*, credits(kind, role, department, sort_order, source, title:titles!inner(${TITLE_CARD_COLUMNS}))`,
    )
    .eq("tmdb_id", tmdbId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { credits, ...person } = data as unknown as PersonRow & {
    credits: (PersonCredit & { source: string })[];
  };
  const grouped: PersonPage["credits"] = { acting: [], directing: [], writing: [], other: [] };
  for (const credit of dedupePersonCredits(credits)) grouped[groupFor(credit)].push(credit);
  for (const group of GROUP_ORDER) {
    // Newest first; undated (upcoming or unknown) titles sink to the end.
    grouped[group].sort((a, b) =>
      (b.title.release_date ?? "").localeCompare(a.title.release_date ?? ""),
    );
  }
  return { ...person, credits: grouped };
}

/** The titles in one of the curated lists the nightly refresh keeps (trending, popular, ...). */
export async function getCatalogList(
  client: ScreenbuffClient,
  key: string,
  limit = 20,
): Promise<TitleCard[]> {
  const { data, error } = await client
    .from("catalog_lists")
    .select(`position, title:titles!inner(${TITLE_CARD_COLUMNS})`)
    .eq("list_key", key)
    .order("position")
    .limit(limit);
  if (error) throw error;
  return (data as unknown as { title: TitleCard }[]).map((r) => r.title);
}

/** Community rating. Null when nobody has rated the title yet. */
export async function getRatingSummary(
  client: ScreenbuffClient,
  titleId: number,
): Promise<RatingSummary | null> {
  const { data, error } = await client.rpc("title_rating_summary", { p_title_id: titleId });
  if (error) throw error;
  const row = data[0];
  return row && row.total > 0 ? row : null;
}

/** Reviews for a title, most liked first. `page` starts at 0. */
export async function getTitleReviews(
  client: ScreenbuffClient,
  titleId: number,
  page = 0,
): Promise<TitleReview[]> {
  const { data, error } = await client.rpc("title_reviews", {
    p_title_id: titleId,
    p_limit: REVIEWS_PAGE_SIZE,
    p_offset: page * REVIEWS_PAGE_SIZE,
  });
  if (error) throw error;
  const supporters = await supporterIds(
    client,
    data.map((r) => r.user_id),
  );
  return data.map((r) => ({ ...r, supporter: supporters.has(r.user_id) }));
}

export async function getBestEpisodes(
  client: ScreenbuffClient,
  titleId: number,
): Promise<BestEpisode[]> {
  const { data, error } = await client.rpc("best_episodes", { p_title_id: titleId });
  if (error) throw error;
  return data;
}

export async function listStreamingProviders(
  client: ScreenbuffClient,
): Promise<StreamingProvider[]> {
  const { data, error } = await client
    .from("streaming_providers")
    .select("*")
    .order("display_priority", { nullsFirst: false })
    .order("name");
  if (error) throw error;
  return data;
}

export type PeopleListResult =
  | {
      kind: "person";
      userId: string;
      username: string;
      displayName: string | null;
      avatarUrl: string | null;
    }
  | {
      kind: "list";
      listId: number;
      name: string;
      count: number;
      ownerId: string;
      ownerUsername: string;
    };

/** People (by username or name) and lists (by name), best match first. Needs 2+ characters. */
export async function searchPeopleAndLists(
  client: ScreenbuffClient,
  q: string,
): Promise<PeopleListResult[]> {
  const { data, error } = await client.rpc("search_people_lists", { q });
  if (error) throw error;
  return data.map((r): PeopleListResult =>
    r.kind === "list"
      ? {
          kind: "list",
          listId: r.list_id,
          name: r.list_name,
          count: r.list_count,
          ownerId: r.user_id,
          ownerUsername: r.owner_username,
        }
      : {
          kind: "person",
          userId: r.user_id,
          username: r.username,
          displayName: r.display_name,
          avatarUrl: r.avatar_url,
        },
  );
}
