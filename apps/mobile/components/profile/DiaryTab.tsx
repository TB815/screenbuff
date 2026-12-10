import { diaryDay, DIARY_PAGE_SIZE, getDiary, groupByMonth, type DiaryEntry } from "@screenbuff/db";
import { Body, Button, DiaryRow, EmptyState, Heading } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { titleLink } from "../../lib/titleLink";

/** Everything a person logged, under month headers, with "Show more" for older entries. */
export function DiaryTab({ userId, initial }: { userId: string; initial: DiaryEntry[] }) {
  const router = useRouter();
  const [entries, setEntries] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === DIARY_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // A fresh first page (the profile reloaded) starts the list over.
  useEffect(() => {
    setEntries(initial);
    setHasMore(initial.length === DIARY_PAGE_SIZE);
  }, [initial]);

  async function showMore() {
    const last = entries[entries.length - 1];
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      // The cursor is the last entry shown (its day and id), so same-day logs are never skipped.
      const next = await getDiary(supabase(), userId, {
        before: { watchedOn: last.watched_on, id: last.id },
        limit: DIARY_PAGE_SIZE,
      });
      setEntries((current) => [...current, ...next]);
      setHasMore(next.length === DIARY_PAGE_SIZE);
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
    <YStack gap={24}>
      {groupByMonth(entries).map((group) => (
        <YStack key={group.month} gap={4} role="region" aria-label={group.month}>
          <Heading fontSize={20}>{group.month}</Heading>
          {group.entries.map((log) => {
            const { day, weekday } = diaryDay(log.watched_on);
            return (
              <DiaryRow
                key={log.id}
                day={day}
                weekday={weekday}
                title={log.title.name}
                kind={log.title.media_type === "tv" ? "tv" : "film"}
                rating={log.rating}
                rewatch={log.is_rewatch}
                review={!!log.review}
                imported={log.source === "import"}
                onPress={() => router.push(titleLink(log.title))}
              />
            );
          })}
        </YStack>
      ))}
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load more of the diary. Try again.
        </Body>
      ) : null}
      {hasMore ? (
        <Button
          label="Show more"
          variant="secondary"
          loading={loading}
          onPress={() => void showMore()}
        />
      ) : null}
    </YStack>
  );
}
