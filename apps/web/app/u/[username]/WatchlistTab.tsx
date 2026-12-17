"use client";

import { track } from "@screenbuff/analytics";
import { imageUrl, titlePath } from "@screenbuff/catalog";
import { getMyStreamingServices, getWatchlist, type WatchlistCard } from "@screenbuff/db";
import { Body, Button, Chip, EmptyState, Poster } from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { BlockLink, TextLink } from "../../components/TextLink";

type Filter = "all" | "mine";

/**
 * Everything someone saved for later, newest first, as a poster grid with "Show more". On your
 * own watchlist, "On my services" narrows it to what streams on the services you picked.
 */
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
  const [filter, setFilter] = useState<Filter>("all");
  const [cards, setCards] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === pageSize);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Turning the filter on with no services picked shows a pointer to the services screen.
  const [noServices, setNoServices] = useState(false);
  const onMyServices = filter === "mine";

  async function showMore() {
    const last = cards[cards.length - 1];
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await getWatchlist(createClient(), userId, {
        before: { addedAt: last.addedAt, titleId: last.id },
        limit: pageSize,
        onMyServices,
      });
      setCards((current) => [...current, ...next]);
      setHasMore(next.length === pageSize);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function toggle() {
    setFailed(false);
    if (onMyServices) {
      setFilter("all");
      setNoServices(false);
      setCards(initial);
      setHasMore(initial.length === pageSize);
      return;
    }
    setFilter("mine");
    track("watchlist_filtered");
    setLoading(true);
    try {
      const client = createClient();
      if ((await getMyStreamingServices(client)).length === 0) {
        setNoServices(true);
        setCards([]);
        setHasMore(false);
        return;
      }
      const next = await getWatchlist(client, userId, { limit: pageSize, onMyServices: true });
      setCards(next);
      setHasMore(next.length === pageSize);
    } catch {
      setFailed(true);
      setCards([]);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }

  if (initial.length === 0) {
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
      {isSelf ? (
        <XStack>
          <Chip
            selected={onMyServices}
            icon={onMyServices ? "check" : undefined}
            disabled={loading && !onMyServices}
            onPress={() => void toggle()}
          >
            On my services
          </Chip>
        </XStack>
      ) : null}
      {onMyServices && noServices ? (
        <YStack gap={8}>
          <Body>Pick your streaming services to use this filter.</Body>
          <TextLink href="/welcome/services">Pick services</TextLink>
        </YStack>
      ) : null}
      {onMyServices && !noServices && !loading && !failed && cards.length === 0 ? (
        <Body color="$textMuted">
          Nothing on your watchlist is streaming on your services right now.
        </Body>
      ) : null}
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
