import { imageUrl } from "@screenbuff/catalog";
import {
  FEED_PAGE_SIZE,
  feedHref,
  getFeed,
  mutedMatch,
  timeAgo,
  withoutSpoilers,
  type FeedItem as Item,
  type Loaded,
} from "@screenbuff/db";
import {
  Button,
  EmptyState,
  FeedItem,
  Heading,
  IconButton,
  MiniPoster,
  MutedCollapse,
  ReviewText,
  textLineHeight,
} from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { usePaged } from "../../lib/usePaged";
import { useReviewText } from "../../lib/useReviewText";
import { ErrorText } from "../ErrorText";
import { Loading, Unavailable } from "../LoadStates";
import { ReportFlow, useMutedWords, type ReportSubject } from "../safety";
import { ShowMore } from "../ShowMore";

async function feedPage(last?: Item): Promise<Item[]> {
  const items = await getFeed(supabase(), {
    before: last && { at: last.at, key: last.key },
    limit: FEED_PAGE_SIZE,
  });
  return items.map(withoutSpoilers);
}

/** The first page, for Home to load. `userId` is whose feed it is (nobody's until sign-in). */
export async function loadFeed(userId: string | null): Promise<Loaded<Item[]>> {
  return { status: "ok", data: userId ? await feedPage() : [] };
}

function FeedReview({
  logId,
  review,
  spoiler,
  mutedWords,
  onReport,
}: {
  logId: number;
  review: string;
  spoiler: boolean;
  mutedWords: string[];
  /** Opens the report sheet; left out on your own review. */
  onReport?: () => void;
}) {
  const { text, onReveal, error } = useReviewText(logId, review);
  return (
    <>
      <MutedCollapse phrase={mutedMatch(text, mutedWords)}>
        <ReviewText text={text} spoiler={spoiler} onReveal={onReveal} numberOfLines={4} />
      </MutedCollapse>
      {onReport ? <IconButton icon="flag" label="Report" onPress={onReport} /> : null}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

function FeedList({ initial, onChanged }: { initial: Item[]; onChanged: () => void }) {
  const router = useRouter();
  const mutedWords = useMutedWords(true);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);
  const list = usePaged(initial, FEED_PAGE_SIZE, (item) => item.key, feedPage);
  if (list.items.length === 0) {
    return (
      <EmptyState
        title="Follow people to see what they're watching."
        action={
          <Button label="Find people" variant="secondary" onPress={() => router.push("/search")} />
        }
      />
    );
  }
  return (
    <>
      <YStack>
        {list.items.map((item) => {
          const href = feedHref(item);
          return (
            <FeedItem
              key={item.key}
              verb={item.kind}
              user={item.actor.display_name || `@${item.actor.username}`}
              onUserPress={() => router.push(`/u/${item.actor.username}`)}
              avatarUrl={item.actor.avatar_url}
              supporter={item.actor.supporter}
              title={item.title?.name ?? item.listName ?? ""}
              rating={item.rating}
              time={timeAgo(item.at)}
              href={href}
              onTitlePress={() => router.push(href)}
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
                  mutedWords={mutedWords}
                  onReport={
                    item.actor.username
                      ? () =>
                          setReporting({
                            target: { kind: "review", id: item.logId as number },
                            authorName: item.actor.display_name || `@${item.actor.username}`,
                            authorUsername: item.actor.username,
                          })
                      : undefined
                  }
                />
              ) : null}
            </FeedItem>
          );
        })}
      </YStack>
      {reporting ? (
        <ReportFlow subject={reporting} onClose={() => setReporting(null)} onChanged={onChanged} />
      ) : null}
      <ShowMore list={list} />
    </>
  );
}

/**
 * What the people you follow have been logging, reviewing, ranking and listing, newest first. It
 * loads apart from the rest of Home, so neither holds the other up.
 */
export function FriendsFeed({
  loaded,
  onRetry,
  onChanged,
}: {
  loaded: Loaded<Item[]> | null;
  onRetry: () => void;
  /** Someone was muted or blocked from a review here: load the feed again. */
  onChanged: () => void;
}) {
  return (
    <YStack gap={8} role="region" aria-label="From people you follow">
      <Heading fontSize={20} lineHeight={textLineHeight(24)}>
        From people you follow
      </Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={onRetry} /> : null}
      {loaded?.status === "ok" ? <FeedList initial={loaded.data} onChanged={onChanged} /> : null}
    </YStack>
  );
}
