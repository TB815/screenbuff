import { track } from "@screenbuff/analytics";
import {
  getProfileStats,
  getSupporterStats,
  getWrappedYears,
  moreStatsView,
  statsViewData,
  type Loaded,
  type ProfileStats,
  type SupporterStats,
} from "@screenbuff/db";
import { EmptyState, MoreStats, StatsView } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";
import { Loading, Unavailable } from "../LoadStates";

type StatsData = {
  /** Null when the database says this profile is hidden from you. */
  stats: ProfileStats | null;
  /** The newest year of yours that Wrapped can play, or null. */
  wrappedYear: number | null;
  /** A supporter's extra stats, for the same year; null on anyone else's profile. */
  more: SupporterStats | null;
};

async function loadStats(
  username: string,
  year: number | null,
  isOwn: boolean,
  supporter: boolean,
): Promise<Loaded<StatsData>> {
  const client = supabase();
  const [stats, wrappedYears, more] = await Promise.all([
    getProfileStats(client, username, year ?? undefined),
    // A failed Wrapped check only hides the Wrapped card.
    isOwn ? getWrappedYears(client).catch(() => [] as number[]) : Promise.resolve<number[]>([]),
    // Yours alone, and only while you're a supporter; the free stats show even if these fail.
    isOwn && supporter
      ? getSupporterStats(client, year ?? undefined).catch(() => null)
      : Promise.resolve(null),
  ]);
  return { status: "ok", data: { stats, wrappedYear: wrappedYears[0] ?? null, more } };
}

/**
 * A profile's Stats tab: all time or one year, plus your own Wrapped when it is open. Anyone who
 * can see the profile can see its stats; the database decides (a hidden answer is the private state).
 */
export function StatsTab({
  username,
  isOwn,
  supporter,
  ownerFirstName,
}: {
  username: string;
  isOwn: boolean;
  /** Whether this profile's owner is a supporter (your own then has More stats). */
  supporter: boolean;
  ownerFirstName: string;
}) {
  const router = useRouter();
  const [year, setYear] = useState<number | null>(null);
  const { loaded, retry } = useLoaded(
    useCallback(
      () => loadStats(username, year, isOwn, supporter),
      [username, year, isOwn, supporter],
    ),
  );

  useEffect(() => {
    track("stats_viewed", { own: isOwn });
  }, [isOwn]);

  if (loaded === null) return <Loading label="Loading stats" />;
  if (loaded.status !== "ok") return <Unavailable onRetry={retry} />;
  const { stats, wrappedYear, more } = loaded.data;
  if (!stats) return <EmptyState title="This account is private." />;
  return (
    <YStack>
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
      {more ? <MoreStats stats={moreStatsView(more)} /> : null}
    </YStack>
  );
}
