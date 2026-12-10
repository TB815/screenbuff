import { titlePath } from "@screenbuff/catalog";
import type { TitleCard } from "@screenbuff/db";

/** The path of a title's screen. */
export const titleLink = (t: Pick<TitleCard, "media_type" | "tmdb_id" | "name">) =>
  titlePath({
    media_type: t.media_type === "tv" ? "tv" : "movie",
    tmdb_id: t.tmdb_id,
    name: t.name,
  });
