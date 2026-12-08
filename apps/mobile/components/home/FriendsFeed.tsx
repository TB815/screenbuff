import { imageUrl } from "@screenbuff/catalog";
import {
  FEED_PAGE_SIZE,
  feedHref,
  getFeed,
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
  MiniPoster,
  ReviewText,
  textLineHeight,
} from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { usePaged } from "../../lib/usePaged";
import { useReviewText } from "../../lib/useReviewText";
import { ErrorText } from "../ErrorText";
import { Loading, Unavailable } from "../LoadStates";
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
}: {
  logId: number;
  review: string;
  spoiler: boolean;
}) {
  const { text, onReveal, error } = useReviewText(logId, review);
  return (
    <>
      <ReviewText text={text} spoiler={spoiler} onReveal={onReveal} numberOfLines={4} />
      <ErrorText>{error}</ErrorText>
    </>
  );
}

function FeedList({ initial }: { initial: Item[] }) {
  const router = useRouter();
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
                />
              ) : null}
            </FeedItem>
          );
        })}
      </YStack>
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
}: {
  loaded: Loaded<Item[]> | null;
  onRetry: () => void;
}) {
  return (
    <YStack gap={8} role="region" aria-label="From people you follow">
      <Heading fontSize={20} lineHeight={textLineHeight(24)}>
        From people you follow
      </Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={onRetry} /> : null}
      {loaded?.status === "ok" ? <FeedList initial={loaded.data} /> : null}
    </YStack>
  );
}
