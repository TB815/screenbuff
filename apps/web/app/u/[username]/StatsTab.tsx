"use client";

import { track } from "@screenbuff/analytics";
import {
  formatHours,
  genreBars,
  movieTvBars,
  ratingBuckets,
  type ProfileStats,
} from "@screenbuff/db";
import { StatsView, type StatsViewData } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Set when Wrapped is opened from here, so closing it puts focus back on the entry card. */
export const WRAPPED_OPENER_KEY = "screenbuff.wrapped.opener";

export function statsViewData(stats: ProfileStats): StatsViewData {
  return {
    films: stats.films,
    shows: stats.shows,
    hours: formatHours(stats.minutes.movies + stats.minutes.tv),
    ratingCounts: ratingBuckets(stats),
    genres: genreBars(stats),
    actors: stats.actors.map((a) => ({ label: a.name, value: a.count })),
    directors: stats.directors.map((d) => ({ label: d.name, value: d.count })),
    movieTv: movieTvBars(stats),
    months: stats.months,
  };
}

/** A profile's Stats tab: all time or one year (?year=), plus your own Wrapped when it is open. */
export function StatsTab({
  stats,
  year,
  base,
  isOwn,
  ownerFirstName,
  wrappedYear,
}: {
  stats: ProfileStats;
  year: number | null;
  /** The profile's address, like /u/dana. */
  base: string;
  isOwn: boolean;
  ownerFirstName: string;
  /** The newest year of yours that Wrapped can play, or null. */
  wrappedYear: number | null;
}) {
  const router = useRouter();

  useEffect(() => {
    track("stats_viewed", { own: isOwn });
  }, [isOwn]);

  // Back from Wrapped: put focus where it was.
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(WRAPPED_OPENER_KEY) !== "1") return;
      window.sessionStorage.removeItem(WRAPPED_OPENER_KEY);
    } catch {
      return;
    }
    document.querySelector<HTMLElement>('[aria-label^="Play your"]')?.focus();
  }, []);

  return (
    <StatsView
      stats={statsViewData(stats)}
      year={year}
      years={stats.years}
      onYearChange={(next) =>
        router.push(`${base}?tab=stats${next === null ? "" : `&year=${next}`}`)
      }
      isOwn={isOwn}
      ownerFirstName={ownerFirstName}
      wrappedEntry={
        isOwn && wrappedYear !== null
          ? {
              year: wrappedYear,
              onPlay: () => {
                try {
                  window.sessionStorage.setItem(WRAPPED_OPENER_KEY, "1");
                } catch {
                  // Without storage focus just isn't restored.
                }
                router.push(`/wrapped/${wrappedYear}`);
              },
            }
          : undefined
      }
    />
  );
}
