import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  getCatalogList,
  getDiary,
  getNotices,
  homeEmpty,
  markNoticesSeen,
  type AccountNotice,
  type DiaryEntry,
  type Loaded,
  type TitleCard,
  diaryDay,
} from "@screenbuff/db";
import {
  Body,
  DiaryRow,
  EmptyState,
  Heading,
  NoticeBanner,
  PosterRow,
  textLineHeight,
} from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { XStack, YStack } from "tamagui";
import { Bell } from "../../components/Bell";
import { FriendsFeed, loadFeed } from "../../components/home/FriendsFeed";
import { PicksSection } from "../../components/home/PicksSection";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";
import { useUnread } from "../../lib/useUnread";

// The curated lists the nightly refresh keeps, in the order Home shows them (as on the web).
const ROWS: { key: string; title: string }[] = [
  { key: "trending_week", title: "Trending this week" },
  { key: "now_playing", title: "New in theaters" },
  { key: "on_the_air", title: "New episodes" },
  { key: "upcoming", title: "Coming soon" },
];

type HomeRow = { key: string; title: string; titles: TitleCard[] };
type HomeData = { rows: HomeRow[]; recent: DiaryEntry[]; notices: AccountNotice[] };

function asTitle(t: TitleCard) {
  return { media_type: t.media_type as "movie" | "tv", tmdb_id: t.tmdb_id, name: t.name };
}

async function loadHome(userId: string | null): Promise<Loaded<HomeData>> {
  const client = supabase();
  const [rows, recent, notices] = await Promise.all([
    Promise.all(
      ROWS.map(async (row): Promise<HomeRow> => ({
        ...row,
        titles: await getCatalogList(client, row.key),
      })),
    ),
    userId ? getDiary(client, userId, { limit: 5 }) : Promise.resolve<DiaryEntry[]>([]),
    // A note from Screenbuff (a removal, a warning) never holds Home up.
    userId
      ? getNotices(client)
          .then((all) => all.filter((n) => !n.seen))
          .catch((): AccountNotice[] => [])
      : Promise.resolve<AccountNotice[]>([]),
  ]);
  return { status: "ok", data: { rows, recent, notices } };
}

/** Home: your latest logs, the friends feed, then the trending and new-release rows (the same as the web). */
export default function Home() {
  const router = useRouter();
  const { state } = useAuth();
  // Loaded per person, so one account's feed and logs never show for the next. A refresh that fails
  // keeps what's already showing; only an empty screen turns into the error.
  const userId = state.status === "ready" ? state.userId : null;
  const feed = useLoaded(useCallback(() => loadFeed(userId), [userId]));
  const home = useLoaded(useCallback(() => loadHome(userId), [userId]));
  const bell = useUnread(userId);
  const data = home.loaded?.status === "ok" ? home.loaded.data : null;
  const [dismissed, setDismissed] = useState<number[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  // The gate already keeps people without a username out; checking here too means Home
  // never shows without one, even for a moment.
  if (state.status !== "ready" || !state.username) return null;

  const filled = data ? data.rows.filter((row) => row.titles.length > 0) : [];
  const recent = data?.recent ?? [];
  const notices = (data?.notices ?? []).filter((n) => !dismissed.includes(n.id));

  const feedCount = feed.loaded?.status === "ok" ? feed.loaded.data.length : 0;
  const empty =
    data && feed.loaded
      ? homeEmpty({ rows: filled.length, recent: recent.length, feed: feedCount, failed: false })
      : null;

  return (
    <Scroller
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void Promise.all([home.reload(), feed.reload(), bell.reload()]).finally(() =>
          setRefreshing(false),
        );
      }}
    >
      {notices.length > 0 ? (
        <YStack gap={8}>
          {notices.map((n) => (
            <NoticeBanner
              key={n.id}
              message={n.message}
              onDismiss={() => {
                setDismissed((current) => [...current, n.id]);
                // Seen is for all of them at once; the rest come back next time if this fails.
                void markNoticesSeen(supabase()).catch(() => {});
              }}
            />
          ))}
        </YStack>
      ) : null}

      <XStack gap={8} alignItems="flex-start">
        <YStack flex={1} minWidth={0} gap={6}>
          <Heading fontSize={34} lineHeight={textLineHeight(36)} letterSpacing={-0.7}>
            What did you watch?
          </Heading>
          <Body color="$textMuted">Welcome, @{state.username}</Body>
        </YStack>
        <Bell unread={bell.unread} />
      </XStack>

      {home.loaded === null ? <Loading /> : null}
      {home.loaded && !data ? <Unavailable onRetry={home.retry} /> : null}

      {/* A failure here hides only this row, never the rest of Home. */}
      <PicksSection />

      {recent.length > 0 ? (
        <YStack gap={8}>
          <Heading fontSize={20} lineHeight={textLineHeight(24)}>
            Your recent logs
          </Heading>
          <YStack>
            {recent.map((log) => {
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
                  onPress={() => router.push(titlePath(asTitle(log.title)))}
                />
              );
            })}
          </YStack>
        </YStack>
      ) : null}

      <FriendsFeed
        loaded={feed.loaded}
        onRetry={feed.retry}
        onChanged={() => void Promise.all([feed.reload(), home.reload()])}
      />

      {filled.map((row) => (
        <PosterRow
          key={row.key}
          title={row.title}
          items={row.titles.map((t) => ({
            key: `${t.media_type}:${t.tmdb_id}`,
            title: t.name,
            kind: t.media_type === "tv" ? "tv" : "film",
            imageUrl: imageUrl(t.poster_path, "w342"),
            onPress: () => router.push(titlePath(asTitle(t))),
          }))}
        />
      ))}

      {empty === "empty" ? (
        <EmptyState title="Nothing here yet">
          Search for something you watched recently and log it.
        </EmptyState>
      ) : null}
    </Scroller>
  );
}
