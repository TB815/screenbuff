import { track } from "@screenbuff/analytics";
import { imageUrl } from "@screenbuff/catalog";
import {
  getMyStreamingServices,
  getWatchlist,
  latestOnly,
  WATCHLIST_PAGE_SIZE,
  type WatchlistCard,
} from "@screenbuff/db";
import { Body, Button, Chip, EmptyState, Poster } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { titleLink } from "../../lib/titleLink";

/**
 * Everything someone saved for later, newest first, as a poster grid with "Show more". On your
 * own watchlist, "On my services" narrows it to what streams on the services you picked.
 */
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
  const [onMyServices, setOnMyServices] = useState(false);
  const [cards, setCards] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === WATCHLIST_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  // Turning the filter on with no services picked shows a pointer to the services screen.
  const [noServices, setNoServices] = useState(false);
  // A slow answer from before the filter changed is dropped, never shown.
  const latest = useRef(latestOnly()).current;

  // A fresh first page (the profile reloaded) starts the grid over, unfiltered.
  useEffect(() => {
    latest.cancel();
    setLoading(false);
    setOnMyServices(false);
    setNoServices(false);
    setCards(initial);
    setHasMore(initial.length === WATCHLIST_PAGE_SIZE);
  }, [initial, latest]);

  async function showMore() {
    const last = cards[cards.length - 1];
    if (!last) return;
    const request = latest.start();
    setLoading(true);
    setFailed(false);
    try {
      const next = await getWatchlist(supabase(), userId, {
        before: { addedAt: last.addedAt, titleId: last.id },
        limit: WATCHLIST_PAGE_SIZE,
        onMyServices,
      });
      if (!latest.isCurrent(request)) return;
      setCards((current) => [...current, ...next]);
      setHasMore(next.length === WATCHLIST_PAGE_SIZE);
    } catch {
      if (latest.isCurrent(request)) setFailed(true);
    } finally {
      if (latest.isCurrent(request)) setLoading(false);
    }
  }

  async function toggle() {
    setFailed(false);
    if (onMyServices) {
      latest.cancel();
      setOnMyServices(false);
      setNoServices(false);
      setLoading(false);
      setCards(initial);
      setHasMore(initial.length === WATCHLIST_PAGE_SIZE);
      return;
    }
    const request = latest.start();
    setOnMyServices(true);
    track("watchlist_filtered");
    setLoading(true);
    try {
      const client = supabase();
      const services = await getMyStreamingServices(client);
      if (!latest.isCurrent(request)) return;
      if (services.length === 0) {
        setNoServices(true);
        setCards([]);
        setHasMore(false);
        return;
      }
      const next = await getWatchlist(client, userId, {
        limit: WATCHLIST_PAGE_SIZE,
        onMyServices: true,
      });
      if (!latest.isCurrent(request)) return;
      setCards(next);
      setHasMore(next.length === WATCHLIST_PAGE_SIZE);
    } catch {
      if (!latest.isCurrent(request)) return;
      setFailed(true);
      setCards([]);
      setHasMore(false);
    } finally {
      if (latest.isCurrent(request)) setLoading(false);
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
            onPress={() => void toggle()}
          >
            On my services
          </Chip>
        </XStack>
      ) : null}
      {onMyServices && noServices ? (
        <YStack gap={8}>
          <Body>Pick your streaming services to use this filter.</Body>
          <XStack>
            <Button
              label="Pick services"
              variant="secondary"
              onPress={() => router.push("/welcome/services")}
            />
          </XStack>
        </YStack>
      ) : null}
      {onMyServices && !noServices && !loading && !failed && cards.length === 0 ? (
        <Body color="$textMuted">
          Nothing on your watchlist is streaming on your services right now.
        </Body>
      ) : null}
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
