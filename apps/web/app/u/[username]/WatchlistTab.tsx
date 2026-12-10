"use client";

import { imageUrl, titlePath } from "@screenbuff/catalog";
import { getWatchlist, type WatchlistCard } from "@screenbuff/db";
import { Body, Button, EmptyState, Poster } from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { BlockLink } from "../../components/TextLink";

/** Everything someone saved for later, newest first, as a poster grid with "Show more". */
export function WatchlistTab({
  userId,
  username,
  isSelf,
  initial,
  pageSize,
}: {
  userId: string;
  username: string;
  isSelf: boolean;
  initial: WatchlistCard[];
  pageSize: number;
}) {
  const [cards, setCards] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === pageSize);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function showMore() {
    const last = cards[cards.length - 1];
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await getWatchlist(createClient(), userId, {
        before: { addedAt: last.addedAt, titleId: last.id },
        limit: pageSize,
      });
      setCards((current) => [...current, ...next]);
      setHasMore(next.length === pageSize);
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
      <XStack gap={16} flexWrap="wrap">
        {cards.map((t) => {
          const tv = t.media_type === "tv";
          return (
            <BlockLink
              key={t.id}
              href={titlePath({
                media_type: tv ? "tv" : "movie",
                tmdb_id: t.tmdb_id,
                name: t.name,
              })}
              label={t.name}
            >
              <Poster
                title={t.name}
                kind={tv ? "tv" : "film"}
                imageUrl={imageUrl(t.poster_path, "w185")}
                size="sm"
              />
            </BlockLink>
          );
        })}
      </XStack>
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load more of the watchlist. Try again.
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
