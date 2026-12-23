// The logic behind the log sheet, the Top 5 editor and the episode list, shared by the web
// (LogDialog, Top5Dialog, EpisodesTab, TitlePage) and the app (LogSheet, Top5Screen,
// EpisodesTab, TitleScreen). Only the layout differs per platform.
import type { SeasonWithEpisodes, TitleReview } from "./catalog";
import { HELD_REMOVED_COPY, heldFormText, type HeldNotes, type HeldText, isHeld } from "./checks";
import type { UserRow } from "./current-user";
import { formatRating } from "./rating";
import { watchedLabel } from "./format";
import type { Log, LogInput } from "./logs";
import { autoBlurred, isBlurred } from "./spoilers";
import type { Top5Pick, Top5Reason, Top5Row, Top5Check } from "./top5";

/** The words shown when a save fails for a reason we can't explain (usually the connection). */
export const SAVE_FAILED_COPY = "We couldn't save that just now. Try again in a moment.";

export type LogKind = "movie" | "show" | "season";

/** What you've logged of one title, as the title page needs it. */
export interface MyTitleLogs {
  /** Your newest log of the whole title (not a single season), or null. */
  latest: Log | null;
  /** That log's rating: the "You rated it 4.5" button. */
  myRating: number | null;
  /** Shows only: your show review (one per person), or null. */
  showLog: Log | null;
}

/** `myLogs` is newest first, as getMyLogsForTitle returns it. */
export function myTitleLogs(myLogs: readonly Log[], tv: boolean): MyTitleLogs {
  const latest = myLogs.find((log) => log.kind !== "season") ?? null;
  return {
    latest,
    myRating: latest?.rating ?? null,
    showLog: tv ? (myLogs.find((log) => log.kind === "show") ?? null) : null,
  };
}

/** One of your own reviews on a title page, with what there is to tell you about it. */
export type MyReview = TitleReview & {
  held: HeldText | null;
  /** Only we covered it: say why, with "Not a spoiler". */
  auto_blurred?: boolean;
};

/**
 * Your reviews of the whole title that have something to tell you (see MyReview), in the shape of the Reviews
 * tab. Likes an earlier version may have aren't counted here. Show them with withMyReviews.
 */
export function myMarkedReviews(
  myLogs: readonly Log[],
  me: Pick<UserRow, "id" | "username" | "display_name" | "avatar_url" | "supporter">,
): MyReview[] {
  return myLogs.flatMap((log) => {
    if (log.kind === "season" || log.review === null) return [];
    if (!log.held && !autoBlurred(log)) return [];
    return [
      {
        log_id: log.id,
        user_id: me.id,
        username: me.username ?? "",
        display_name: me.display_name ?? "",
        avatar_url: me.avatar_url ?? "",
        supporter: me.supporter ?? false,
        rating: log.rating ?? 0,
        review: log.review,
        contains_spoilers: isBlurred(log),
        is_rewatch: log.is_rewatch,
        watched_on: log.watched_on,
        source: log.source,
        like_count: 0,
        liked_by_me: false,
        held: log.held ?? null,
        auto_blurred: autoBlurred(log) || undefined,
      },
    ];
  });
}

/** Your review of one season, which "Review this season" opens prefilled. */
export function seasonLogFor(myLogs: readonly Log[], seasonId: number): Log | null {
  return myLogs.find((log) => log.kind === "season" && log.season_id === seasonId) ?? null;
}

/**
 * How the log sheet opens. A movie you've logged before first asks "Edit last log" or
 * "Log again"; everything else goes straight to the form.
 */
export function logSheetStartsWithChoice(
  kind: LogKind,
  existing: Log | null | undefined,
  previous: Log | null | undefined,
): boolean {
  return kind === "movie" && !!previous && !existing;
}

/**
 * The log the form edits, if any: shows and seasons always edit your one log; a movie edits
 * your last log only when you chose "Edit last log", and "Log again" starts a new one.
 */
export function logBeingEdited(
  kind: LogKind,
  choice: "edit" | "again" | null,
  existing: Log | null | undefined,
  previous: Log | null | undefined,
): Log | null {
  if (kind !== "movie") return existing ?? null;
  return choice === "edit" ? (existing ?? previous ?? null) : null;
}

/** "I've seen this before" starts on when you've logged this movie before. */
export function rewatchDefault(kind: LogKind, previous: Log | null | undefined): boolean {
  return kind === "movie" && !!previous;
}

/** "You logged this on Nov 2 and rated it 4.5." above "Edit last log" / "Log again". */
export function previousLogSummary(previous: Pick<Log, "watched_on" | "rating">): string {
  const when = watchedLabel(previous.watched_on).replace("Watched ", "on ");
  const rated = previous.rating !== null ? ` and rated it ${formatRating(previous.rating)}` : "";
  return `You logged this ${when}${rated}.`;
}

/** Why a watched-on day can't be saved: not a real day, or later than today. */
export type WatchedOnProblem = "invalid" | "future";

/** `today` is localToday(). Days are "YYYY-MM-DD", so later days sort later as text. */
export function watchedOnProblem(value: string, today: string): WatchedOnProblem | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "invalid";
  const d = new Date(`${value}T00:00:00Z`);
  // Rejects days that don't exist, like 2026-02-30 (Date rolls it over to March).
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return "invalid";
  return value > today ? "future" : null;
}

export const WATCHED_ON_COPY: Record<WatchedOnProblem, string> = {
  invalid: "Enter a day like 2026-11-25.",
  future: "That day hasn't happened yet.",
};

/** What's in the log form when you press Save. */
export interface LogFormState {
  titleId: number;
  mediaType: string;
  kind: LogKind;
  seasonId?: number;
  watchedOn: string;
  rating: number;
  review: string;
  spoilers: boolean;
  rewatch: boolean;
  liked: boolean;
  /** "Watched through season", shows only. */
  through: number | null;
}

/** The title_logged event: only yes/no details, never the title or the review text. */
export interface TitleLoggedEvent {
  media_type: string;
  rated: true;
  reviewed: boolean;
  rewatch: boolean;
  spoiler: boolean;
}

/**
 * The form turned into what saveLog takes, and the analytics event to send once it's saved.
 * A blank review is no review, and "Contains spoilers" only counts when there's text.
 * `isNew` is false when editing a saved log: then `event` is null, so each log counts once. Pass the
 * review the form `opened` with: if it is still the same, it is left out of the save, so a review
 * that is waiting to be checked keeps its place.
 */
export function logFromForm(
  form: LogFormState,
  isNew: boolean,
  opened?: string,
): { input: LogInput; event: TitleLoggedEvent | null } {
  const reviewed = form.review.trim().length > 0;
  const spoiler = reviewed && form.spoilers;
  return {
    input: {
      titleId: form.titleId,
      kind: form.kind,
      seasonId: form.seasonId,
      watchedOn: form.watchedOn,
      rating: form.rating,
      review: !isNew && form.review === opened ? undefined : reviewed ? form.review : null,
      containsSpoilers: spoiler,
      isRewatch: form.rewatch,
      liked: form.liked,
      watchedThroughSeason: form.kind === "show" ? form.through : null,
    },
    event: isNew
      ? {
          media_type: form.mediaType,
          rated: true,
          reviewed,
          rewatch: form.rewatch,
          spoiler,
        }
      : null,
  };
}

/** Right after your first rating of a show (and no Top 5 yet), the "Pick your Top 5" tip shows. */
export function showsTop5Coach(
  saved: Pick<Log, "kind">,
  created: boolean,
  picks: number,
  alreadySeen: boolean,
): boolean {
  return created && saved.kind === "show" && picks === 0 && !alreadySeen;
}

/** One pick in the Top 5 editor (the shape of Top5EditorEpisode in @screenbuff/ui). */
export interface Top5EditorPick {
  id: number;
  title: string;
  code: string;
  note: string | null;
  /** Your own note that others can't see yet (or that was removed). */
  held?: HeldText | null;
}

/** An episode's name, or "Episode 3" when TMDB has none. */
export function episodeName(ep: { name: string | null; episode_number: number }): string {
  return ep.name || `Episode ${ep.episode_number}`;
}

/** A season's name, or "Season 2" when TMDB has none. */
export function seasonName(s: { name: string | null; season_number: number }): string {
  return s.name || `Season ${s.season_number}`;
}

/**
 * Your saved Top 5 rows as editor picks, in rank order. Picks of episodes that are no longer
 * listed are left out. `code` is episodeCode from @screenbuff/ui ("S2 E3").
 */
export function top5EditorPicks(
  seasons: readonly SeasonWithEpisodes[],
  rows: readonly Top5Row[],
  code: (season: number, episode: number) => string,
): Top5EditorPick[] {
  const episodes = new Map(seasons.flatMap((s) => s.episodes).map((e) => [e.id, e]));
  return rows.flatMap((pick) => {
    const ep = episodes.get(pick.episode_id);
    if (!ep) return [];
    return [
      {
        id: ep.id,
        title: episodeName(ep),
        code: code(ep.season_number, ep.episode_number),
        note: pick.note,
        held: pick.held,
      },
    ];
  });
}

/**
 * The Reviews tab as you see it: your waiting reviews first (the public list doesn't have them), then
 * the public ones. A review that was let through meanwhile is in both, and then only the public one
 * counts. `mine` comes from myMarkedReviews.
 */
export function withMyReviews<T extends TitleReview>(
  reviews: readonly T[],
  mine: readonly MyReview[],
): MyReview[] {
  const listed = new Set(reviews.map((r) => r.log_id));
  const marks = new Map(mine.filter((r) => !isHeld(r.held)).map((r) => [r.log_id, r]));
  return [
    ...mine.filter((r) => isHeld(r.held) && !listed.has(r.log_id)),
    ...reviews.map((r) => {
      const mark = marks.get(r.log_id);
      return { ...r, held: mark?.held ?? null, auto_blurred: mark?.auto_blurred };
    }),
  ];
}

/**
 * The picks as the editor opens with them: a note that was removed is in its field too, because
 * saving replaces every note, and a blank one would erase it.
 */
export function top5EditorDraft<T extends Pick<Top5EditorPick, "note" | "held">>(
  picks: readonly T[],
): T[] {
  return picks.map((p) => ({ ...p, note: heldFormText(p.note, p.held) || null }));
}

/** Which removed notes are still in their fields as they were. `draft` is what the editor opened with. */
export function removedTop5Notes(
  draft: readonly Pick<Top5EditorPick, "id" | "title" | "note" | "held">[],
  picks: readonly Pick<Top5EditorPick, "id" | "note">[],
): HeldNotes {
  const removed = draft.filter(
    (d) => d.held?.state === "removed" && picks.some((p) => p.id === d.id && p.note === d.note),
  );
  return {
    lines: removed.map((d) => `Your note on ${d.title}: ${HELD_REMOVED_COPY}`),
    hidden: true,
  };
}

/** What saveTop5 takes: a blank note is no note. */
export function top5Payload(picks: readonly Pick<Top5EditorPick, "id" | "note">[]): Top5Pick[] {
  return picks.map((p) => ({ episodeId: p.id, note: p.note?.trim() || null }));
}

/** Friendly words for a Top 5 that can't be saved (from validateTop5 or saveTop5). */
export const TOP5_PROBLEM_COPY: Record<
  Top5Reason | Extract<Top5Check, { ok: false }>["reason"],
  string
> = {
  too_many: "Pick up to five episodes.",
  duplicate: "That episode is already in your Top 5.",
  note_too_long: "Notes can be up to 140 characters.",
  needs_review: "Rate the show first, then pick your Top 5.",
  wrong_show: "One of those episodes isn't from this show. Remove it and try again.",
};

/**
 * "Mark season watched" checks off the episodes not yet checked; once all are checked it reads
 * "Mark season unwatched" and unchecks them all.
 */
export function seasonWatchToggle(
  episodeIds: readonly number[],
  watched: ReadonlySet<number>,
): { allWatched: boolean; ids: number[]; on: boolean } {
  const allWatched = episodeIds.length > 0 && episodeIds.every((id) => watched.has(id));
  return {
    allWatched,
    ids: allWatched ? [...episodeIds] : episodeIds.filter((id) => !watched.has(id)),
    on: !allWatched,
  };
}

/** A review in a list, liked or unliked straight away (and back if saving fails). */
export function withLike<R extends { log_id: number; liked_by_me: boolean; like_count: number }>(
  reviews: readonly R[],
  logId: number,
  liked: boolean,
): R[] {
  return reviews.map((r) =>
    r.log_id === logId && r.liked_by_me !== liked
      ? { ...r, liked_by_me: liked, like_count: r.like_count + (liked ? 1 : -1) }
      : r,
  );
}
