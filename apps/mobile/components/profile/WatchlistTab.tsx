import { imageUrl } from "@screenbuff/catalog";
import { getWatchlist, WATCHLIST_PAGE_SIZE, type WatchlistCard } from "@screenbuff/db";
import { Body, Button, EmptyState, Poster } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { titleLink } from "../../lib/titleLink";

/** Everything someone saved for later, newest first, as a poster grid with "Show more". */
export function WatchlistTab({
  userId,
  username,
  isSelf,
  initial,
}: {
  userId: string;
  username: string;
  isSelf: boolean;
  initial: WatchlistCard[];
}) {
  const router = useRouter();
  const [cards, setCards] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === WATCHLIST_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // A fresh first page (the profile reloaded) starts the grid over.
  useEffect(() => {
    setCards(initial);
    setHasMore(initial.length === WATCHLIST_PAGE_SIZE);
  }, [initial]);

  async function showMore() {
    const last = cards[cards.length - 1];
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await getWatchlist(supabase(), userId, {
        before: { addedAt: last.addedAt, titleId: last.id },
        limit: WATCHLIST_PAGE_SIZE,
      });
      setCards((current) => [...current, ...next]);
      setHasMore(next.length === WATCHLIST_PAGE_SIZE);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (cards.length === 0) {
    return (
      <EmptyState
        title={
          isSelf
            ? "Nothing on your watchlist yet. Tap Watchlist on any movie or show."
            : `Nothing on @${username}'s watchlist yet.`
        }
      />
    );
  }
  return (
    <YStack gap={24}>
      <XStack gap={12} flexWrap="wrap">
        {cards.map((t) => {
          const tv = t.media_type === "tv";
          return (
            <Poster
              key={t.id}
              title={t.name}
              kind={tv ? "tv" : "film"}
              imageUrl={imageUrl(t.poster_path, "w185")}
              size="sm"
              onPress={() => router.push(titleLink(t))}
            />
          );
        })}
      </XStack>
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load more of the watchlist. Try again.
        </Body>
      ) : null}
      {hasMore ? (
        <YStack>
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
