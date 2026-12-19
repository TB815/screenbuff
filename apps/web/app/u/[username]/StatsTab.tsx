"use client";

import { track } from "@screenbuff/analytics";
import {
  moreStatsView,
  statsViewData,
  type ProfileStats,
  type SupporterStats,
} from "@screenbuff/db";
import { MoreStats, StatsView, WRAPPED_ENTRY_ID } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Set when Wrapped is opened from here, so closing it puts focus back on the entry card. */
export const WRAPPED_OPENER_KEY = "screenbuff.wrapped.opener";

/** A profile's Stats tab: all time or one year (?year=), plus your own Wrapped when it is open. */
export function StatsTab({
  stats,
  year,
  base,
  isOwn,
  ownerFirstName,
  wrappedYear,
  more,
}: {
  stats: ProfileStats;
  year: number | null;
  /** The profile's address, like /u/dana. */
  base: string;
  isOwn: boolean;
  ownerFirstName: string;
  /** The newest year of yours that Wrapped can play, or null. */
  wrappedYear: number | null;
  /** A supporter's extra stats, for the same year; null on anyone else's profile. */
  more: SupporterStats | null;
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
    document.getElementById(WRAPPED_ENTRY_ID)?.focus();
  }, []);

  return (
    <>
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
      {more ? <MoreStats stats={moreStatsView(more)} /> : null}
    </>
  );
}
