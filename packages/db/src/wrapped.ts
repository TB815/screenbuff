import type { ScreenbuffClient } from "./client";
import { formatHours } from "./stats";

/** What `my_wrapped` returns. */
export type Wrapped = {
  year: number;
  logged: number;
  minutes: number;
  percentile: number | null;
  top_genre: { name: string; count: number } | null;
  top_episode: { season: number; episode: number; name: string | null; show: string } | null;
  top_rated: { name: string; rating: number } | null;
};

export type WrappedReason = "not_ready" | "no_logs";

export class WrappedError extends Error {
  readonly reason: WrappedReason;
  constructor(reason: WrappedReason) {
    super(`wrapped_${reason}`);
    this.name = "WrappedError";
    this.reason = reason;
  }
}

export type WrappedSlide = {
  tone: "accent" | "surface" | "sticker";
  overline: string;
  value: string;
  label: string;
  sticker?: string;
  last?: true;
};

// The last slide is always accent; the others take these in order, so neighbours never match.
const TONES: WrappedSlide["tone"][] = ["accent", "surface", "sticker", "surface"];

/** The slides to play, in order. A slide with nothing to say is left out. */
export function wrappedSlides(w: Wrapped): WrappedSlide[] {
  const hours = Math.floor(Math.max(0, w.minutes) / 60);
  type Draft = Omit<WrappedSlide, "tone">;
  const drafts: Array<Draft | null> = [
    {
      overline: `Your ${w.year}`,
      value: String(w.logged),
      label: w.logged === 1 ? "movie or show logged" : "movies and shows logged",
      ...(w.percentile !== null ? { sticker: `top ${w.percentile}%` } : {}),
    },
    {
      overline: "Time in the dark",
      value: formatHours(w.minutes),
      label:
        hours >= 48 ? `That's ${Math.floor(hours / 24)} full days.` : "That's a lot of popcorn.",
    },
    w.top_genre
      ? {
          overline: "Your top genre",
          value: w.top_genre.name.toLowerCase(),
          label: `${w.top_genre.count} of them.`,
        }
      : null,
    w.top_episode
      ? {
          overline: "Your #1 episode",
          value: `S${w.top_episode.season} E${w.top_episode.episode}`,
          label: w.top_episode.name
            ? `${w.top_episode.name}, ${w.top_episode.show}`
            : w.top_episode.show,
        }
      : w.top_rated
        ? { overline: "Your top rated", value: `${w.top_rated.rating}★`, label: w.top_rated.name }
        : null,
    {
      overline: "That was your year",
      value: "encore",
      label: "Share it, then go watch something.",
    },
  ];
  const kept = drafts.filter((d): d is Draft => d !== null);
  const slides: WrappedSlide[] = kept.map((draft, i) => ({
    tone: i === kept.length - 1 ? "accent" : (TONES[i] ?? "surface"),
    ...draft,
  }));
  const last = slides[slides.length - 1];
  if (last) last.last = true;
  return slides;
}

/**
 * Whether a year's Wrapped can be opened. The same rule as the database: past years always,
 * the current year from 1 December (US Eastern, `todayEastern` is "YYYY-MM-DD"), staff any time,
 * future years never.
 */
export function wrappedAvailable(year: number, todayEastern: string, isStaff: boolean): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(todayEastern)) return false; // fail closed
  const thisYear = Number(todayEastern.slice(0, 4));
  if (year > thisYear) return false;
  if (year < thisYear) return true;
  return isStaff || todayEastern >= `${year}-12-01`;
}

/** The signed-in person's Wrapped for a year. Throws WrappedError("not_ready" | "no_logs"). */
export async function getWrapped(client: ScreenbuffClient, year: number): Promise<Wrapped> {
  const { data, error } = await client.rpc("my_wrapped", { p_year: year });
  if (error) {
    if (error.message === "wrapped_not_ready") throw new WrappedError("not_ready");
    if (error.message === "no_logs") throw new WrappedError("no_logs");
    throw error;
  }
  return data as unknown as Wrapped;
}

/** Years the signed-in person can open now, newest first. */
export async function getWrappedYears(client: ScreenbuffClient): Promise<number[]> {
  const { data, error } = await client.rpc("my_wrapped_years");
  if (error) throw error;
  return data ?? [];
}
