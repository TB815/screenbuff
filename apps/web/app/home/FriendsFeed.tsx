"use client";

import { imageUrl } from "@screenbuff/catalog";
import {
  FEED_PAGE_SIZE,
  feedHref,
  firstPage,
  getFeed,
  nextPage,
  type FeedItem as Item,
} from "@screenbuff/db";
import {
  Body,
  Button,
  EmptyState,
  FeedItem,
  Heading,
  MiniPoster,
  ReviewText,
} from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { RelativeTime } from "../components/RelativeTime";
import { TextLink } from "../components/TextLink";
import { useReviewText } from "../components/useReviewText";

function FeedReview({
  logId,
  review,
  spoiler,
}: {
  logId: number;
  review: string;
  spoiler: boolean;
}) {
  const { text, onReveal, failed } = useReviewText(logId, review);
  return (
    <>
      <ReviewText text={text} spoiler={spoiler} onReveal={onReveal} numberOfLines={4} />
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load this review. Try again.
        </Body>
      ) : null}
    </>
  );
}

/** What the people you follow have been logging, reviewing, ranking and listing, newest first. */
export function FriendsFeed({
  initial,
}: {
  /** The first page, or null when it couldn't be loaded. */
  initial: Item[] | null;
}) {
  const router = useRouter();
  const [list, setList] = useState(() => firstPage(initial ?? [], FEED_PAGE_SIZE));
  const { items, hasMore } = list;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // A fresh first page from the server starts the feed over.
  useEffect(() => {
    setList(firstPage(initial ?? [], FEED_PAGE_SIZE));
    setFailed(false);
  }, [initial]);

  async function showMore() {
    const last = list.last;
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await getFeed(createClient(), {
        before: { at: last.at, key: last.key },
        limit: FEED_PAGE_SIZE,
      });
      setList((current) => nextPage(current, last, next, FEED_PAGE_SIZE, (item) => item.key));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="From people you follow">
      <YStack gap={8} maxWidth={640}>
        <Heading render="h2">From people you follow</Heading>
        {initial === null ? (
          <YStack gap={12} alignItems="flex-start">
            <Body role="alert" color="$danger">
              We couldn&apos;t load this right now. Try again in a minute.
            </Body>
            <Button label="Try again" variant="secondary" onPress={() => router.refresh()} />
          </YStack>
        ) : items.length === 0 ? (
          <EmptyState
            title="Follow people to see what they're watching."
            action={<TextLink href="/search">Find people</TextLink>}
          />
        ) : null}
        <YStack>
          {items.map((item) => (
            <FeedItem
              key={item.key}
              verb={item.kind}
              user={item.actor.display_name || `@${item.actor.username}`}
              userHref={item.actor.username ? `/u/${item.actor.username}` : undefined}
              avatarUrl={item.actor.avatar_url}
              title={item.title?.name ?? item.listName ?? ""}
              rating={item.rating}
              time={<RelativeTime iso={item.at} />}
              href={feedHref(item)}
              poster={
                item.title ? (
                  <MiniPoster
                    url={imageUrl(item.title.poster_path, "w185")}
                    letter={item.title.name}
                  />
                ) : undefined
              }
            >
              {item.kind === "reviewed" && item.logId !== null ? (
                <FeedReview
                  logId={item.logId}
                  review={item.review ?? ""}
                  spoiler={item.containsSpoilers}
                />
              ) : null}
            </FeedItem>
          ))}
        </YStack>
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load more. Try again.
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
    </section>
  );
}
