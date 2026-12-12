import { track } from "@screenbuff/analytics";
import {
  getProfileStats,
  getWrappedYears,
  statsViewData,
  type Loaded,
  type ProfileStats,
} from "@screenbuff/db";
import { EmptyState, StatsView } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";
import { Loading, Unavailable } from "../LoadStates";

type StatsData = {
  /** Null when the database says this profile is hidden from you. */
  stats: ProfileStats | null;
  /** The newest year of yours that Wrapped can play, or null. */
  wrappedYear: number | null;
};

async function loadStats(
  username: string,
  year: number | null,
  isOwn: boolean,
): Promise<Loaded<StatsData>> {
  const client = supabase();
  const [stats, wrappedYears] = await Promise.all([
    getProfileStats(client, username, year ?? undefined),
    // A failed Wrapped check only hides the Wrapped card.
    isOwn ? getWrappedYears(client).catch(() => [] as number[]) : Promise.resolve<number[]>([]),
  ]);
  return { status: "ok", data: { stats, wrappedYear: wrappedYears[0] ?? null } };
}

/**
 * A profile's Stats tab: all time or one year, plus your own Wrapped when it is open. Anyone who
 * can see the profile can see its stats; the database decides (a hidden answer is the private state).
 */
export function StatsTab({
  username,
  isOwn,
  ownerFirstName,
}: {
  username: string;
  isOwn: boolean;
  ownerFirstName: string;
}) {
  const router = useRouter();
  const [year, setYear] = useState<number | null>(null);
  const { loaded, retry } = useLoaded(
    useCallback(() => loadStats(username, year, isOwn), [username, year, isOwn]),
  );

  useEffect(() => {
    track("stats_viewed", { own: isOwn });
  }, [isOwn]);

  if (loaded === null) return <Loading label="Loading stats" />;
  if (loaded.status !== "ok") return <Unavailable onRetry={retry} />;
  const { stats, wrappedYear } = loaded.data;
  if (!stats) return <EmptyState title="This account is private." />;
  return (
    <StatsView
      stats={statsViewData(stats)}
      year={year}
      years={stats.years}
      onYearChange={setYear}
      isOwn={isOwn}
      ownerFirstName={ownerFirstName}
      wrappedEntry={
        isOwn && wrappedYear !== null
          ? { year: wrappedYear, onPlay: () => router.push(`/wrapped/${wrappedYear}`) }
          : undefined
      }
    />
  );
}
