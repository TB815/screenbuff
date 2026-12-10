export type ImportSource = "letterboxd" | "imdb" | "trakt";

export type TitleRef = {
  media: "movie" | "tv";
  tmdbId?: number; // Trakt
  imdbId?: string; // IMDb, Trakt ("tt0111161")
  name: string;
  year: number | null;
};

export type ImportItem =
  | {
      kind: "log";
      ref: string;
      title: TitleRef;
      watchedOn: string; // YYYY-MM-DD
      dated: boolean;
      rating: number | null;
      review: string | null;
      rewatch: boolean;
      liked: boolean;
    }
  | { kind: "watchlist"; ref: string; title: TitleRef; addedOn: string }
  | { kind: "favorite"; ref: string; title: TitleRef; position: number /* 1..5 */ }
  | {
      kind: "list_entry";
      ref: string;
      title: TitleRef;
      listKey: string;
      position: number;
      note: string | null;
    }
  | {
      kind: "episodes";
      ref: string;
      title: TitleRef;
      episodes: { season: number; episode: number; watchedOn: string }[];
    };

export type ImportList = { key: string; name: string; description: string | null };

export type SkipReason = "episode_rating" | "unsupported_type" | "bad_row";

export type ImportBundle = {
  source: ImportSource;
  items: ImportItem[];
  lists: ImportList[];
  skipped: { reason: SkipReason; count: number }[];
};

export type ImportFileErrorCode = "not_this_source" | "too_big" | "too_many_items" | "unreadable";

export class ImportFileError extends Error {
  code: ImportFileErrorCode;
  constructor(code: ImportFileErrorCode, message?: string) {
    super(message ?? code);
    this.name = "ImportFileError";
    this.code = code;
  }
}

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_ITEMS = 25_000;

/** Counts skipped rows by reason, keeping first-seen order. */
export class SkipCounter {
  private counts = new Map<SkipReason, number>();
  add(reason: SkipReason): void {
    this.counts.set(reason, (this.counts.get(reason) ?? 0) + 1);
  }
  toArray(): ImportBundle["skipped"] {
    return [...this.counts].map(([reason, count]) => ({ reason, count }));
  }
}

/** Input to each parser: file path (inside the export) to its text. */
export type TextFiles = Record<string, string>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function isoDate(value: string | undefined): string | null {
  const v = (value ?? "").trim();
  return DATE.test(v) ? v : null;
}

export function toYear(value: string | undefined): number | null {
  const n = Number((value ?? "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}
