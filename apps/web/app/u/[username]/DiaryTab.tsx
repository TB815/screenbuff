"use client";

import { titlePath } from "@screenbuff/catalog";
import { getDiary, type DiaryEntry } from "@screenbuff/db";
import { Body, Button, DiaryRow, EmptyState, Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { diaryDay, monthHeading } from "../../../lib/format";
import { createClient } from "../../../lib/supabase/browser";

/** Diary entries grouped by the month they were watched, newest first. */
function byMonth(entries: DiaryEntry[]): { month: string; entries: DiaryEntry[] }[] {
  const groups: { month: string; entries: DiaryEntry[] }[] = [];
  for (const entry of entries) {
    const month = monthHeading(entry.watched_on);
    const last = groups[groups.length - 1];
    if (last?.month === month) last.entries.push(entry);
    else groups.push({ month, entries: [entry] });
  }
  return groups;
}

/** Everything a person logged, under month headers, with "Show more" for older entries. */
export function DiaryTab({
  userId,
  initial,
  pageSize,
}: {
  userId: string;
  initial: DiaryEntry[];
  pageSize: number;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === pageSize);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function showMore() {
    const last = entries[entries.length - 1];
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      // The cursor is the last entry shown (its day and id), so same-day logs are never skipped.
      const next = await getDiary(createClient(), userId, {
        before: { watchedOn: last.watched_on, id: last.id },
        limit: pageSize,
      });
      setEntries((current) => [...current, ...next]);
      setHasMore(next.length === pageSize);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (entries.length === 0) {
    return (
      <EmptyState title="Nothing logged yet">Logged movies and shows show up here.</EmptyState>
    );
  }
  return (
    <YStack gap={32} maxWidth={640}>
      {byMonth(entries).map((group) => (
        <section key={group.month} aria-label={group.month}>
          <YStack gap={4}>
            <Heading render="h2" fontSize={20}>
              {group.month}
            </Heading>
            {group.entries.map((log) => {
              const { day, weekday } = diaryDay(log.watched_on);
              const tv = log.title.media_type === "tv";
              return (
                <DiaryRow
                  key={log.id}
                  day={day}
                  weekday={weekday}
                  title={log.title.name}
                  kind={tv ? "tv" : "film"}
                  rating={log.rating}
                  rewatch={log.is_rewatch}
                  review={!!log.review}
                  onPress={() =>
                    router.push(
                      titlePath({
                        media_type: tv ? "tv" : "movie",
                        tmdb_id: log.title.tmdb_id,
                        name: log.title.name,
                      }),
                    )
                  }
                />
              );
            })}
          </YStack>
        </section>
      ))}
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load more of the diary. Try again.
        </Body>
      ) : null}
      {hasMore ? (
        <YStack alignSelf="flex-start">
          <Button
            label="Show more"
            variant="secondary"
            loading={loading}
            onPress={() => void showMore()}
          />
        </YStack>
      ) : null}
    </YStack>
  );
}
