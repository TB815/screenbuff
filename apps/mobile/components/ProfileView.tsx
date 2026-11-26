import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  diaryDay,
  getDiary,
  getFavorites,
  getProfileByUsername,
  getRecentReviews,
  groupByMonth,
  watchedLabel,
  type DiaryEntry,
  type Loaded,
  type TitleCard,
} from "@screenbuff/db";
import {
  Body,
  Button,
  DiaryRow,
  EmptyState,
  Heading,
  Poster,
  ReviewCard,
  Tabs,
  textLineHeight,
} from "@screenbuff/ui";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { Loading, NotFound, Unavailable } from "./LoadStates";

/** The same page size as the web's diary. */
export const DIARY_PAGE_SIZE = 50;

type Person = { id: string; username: string; displayName: string | null; bio: string | null };

type ProfileData =
  | { person: Person; hidden: true }
  | {
      person: Person;
      hidden: false;
      favorites: { movie: TitleCard[]; tv: TitleCard[] };
      reviews: DiaryEntry[];
      diary: DiaryEntry[];
    };

const asTitle = (t: TitleCard) => ({
  media_type: t.media_type as "movie" | "tv",
  tmdb_id: t.tmdb_id,
  name: t.name,
});

/** Someone's profile, as the web's /u/[username] page loads it (private ones stay hidden). */
async function loadProfile(
  username: string,
  viewerId: string | null,
): Promise<Loaded<ProfileData>> {
  try {
    const client = supabase();
    const profile = await getProfileByUsername(client, username);
    if (!profile?.username) return { status: "not_found" };
    const person = {
      id: profile.id,
      username: profile.username,
      displayName: profile.display_name,
      bio: profile.bio,
    };
    if (profile.is_private && profile.id !== viewerId) {
      return { status: "ok", data: { person, hidden: true } };
    }
    const [favorites, reviews, diary] = await Promise.all([
      getFavorites(client, profile.id),
      getRecentReviews(client, profile.id),
      getDiary(client, profile.id, { limit: DIARY_PAGE_SIZE }),
    ]);
    return { status: "ok", data: { person, hidden: false, favorites, reviews, diary } };
  } catch {
    return { status: "unavailable" };
  }
}

/**
 * A person's profile (ui_kits/mobile/ProfileTabs.jsx): name, @handle and bio, then the Profile
 * tab (Five Favorites, recent reviews) or the Diary tab. Your own profile can edit favorites.
 * It loads again each time it comes into view, so something you just logged shows up.
 */
export function ProfileView({
  username,
  viewerId,
  footer,
}: {
  username: string;
  viewerId: string | null;
  /** Under the tabs: the Profile tab adds account settings and signing out. */
  footer?: ReactNode;
}) {
  const [loaded, setLoaded] = useState<Loaded<ProfileData> | null>(null);
  const [tab, setTab] = useState<"Profile" | "Diary">("Profile");
  const latest = useRef(0);

  const load = useCallback(() => {
    const run = ++latest.current;
    void loadProfile(username, viewerId).then((next) => {
      if (run !== latest.current) return;
      // Keep what's showing if a refresh fails.
      setLoaded((current) => (next.status === "ok" || !current ? next : current));
    });
  }, [username, viewerId]);

  useFocusEffect(load);

  // The footer (settings, sign out) shows whatever happens, so it works offline too.
  if (loaded?.status !== "ok") {
    return (
      <YStack gap={24}>
        {loaded === null ? <Loading /> : null}
        {loaded?.status === "not_found" ? <NotFound /> : null}
        {loaded?.status === "unavailable" ? (
          <Unavailable
            onRetry={() => {
              setLoaded(null);
              load();
            }}
          />
        ) : null}
        {footer}
      </YStack>
    );
  }
  const data = loaded.data;
  const { person } = data;
  const name = person.displayName || `@${person.username}`;
  const isSelf = person.id === viewerId;

  return (
    <YStack gap={24}>
      <YStack gap={6}>
        <Heading fontSize={34} lineHeight={textLineHeight(36)}>
          {name}
        </Heading>
        {person.displayName ? <Body color="$textMuted">@{person.username}</Body> : null}
        {person.bio && !data.hidden ? <Body color="$textSoft">{person.bio}</Body> : null}
      </YStack>
      {data.hidden ? (
        <EmptyState title="This account is private." />
      ) : (
        <YStack gap={20}>
          <Tabs
            items={["Profile", "Diary"]}
            value={tab}
            onChange={(next) => setTab(next === "Diary" ? "Diary" : "Profile")}
          />
          {tab === "Diary" ? (
            <DiaryTab userId={person.id} initial={data.diary} />
          ) : (
            <ProfileTab
              isSelf={isSelf}
              author={name}
              favorites={data.favorites}
              reviews={data.reviews}
            />
          )}
        </YStack>
      )}
      {footer}
    </YStack>
  );
}

function FavoriteRow({ heading, titles }: { heading: string; titles: TitleCard[] }) {
  const router = useRouter();
  return (
    <YStack gap={12} role="region" aria-label={heading}>
      <Heading fontSize={20}>{heading}</Heading>
      {titles.length === 0 ? (
        <Body color="$textMuted">None picked yet.</Body>
      ) : (
        <XStack gap={10} flexWrap="wrap">
          {titles.map((t) => (
            <Poster
              key={t.id}
              title={t.name}
              kind={t.media_type === "tv" ? "tv" : "film"}
              imageUrl={imageUrl(t.poster_path, "w185")}
              size="sm"
              onPress={() => router.push(titlePath(asTitle(t)))}
            />
          ))}
        </XStack>
      )}
    </YStack>
  );
}

/** Five Favorites (movies row, shows row) and recent reviews. Your own profile can edit favorites. */
function ProfileTab({
  isSelf,
  author,
  favorites,
  reviews,
}: {
  isSelf: boolean;
  author: string;
  favorites: { movie: TitleCard[]; tv: TitleCard[] };
  reviews: DiaryEntry[];
}) {
  const router = useRouter();
  return (
    <YStack gap={32}>
      <YStack gap={20}>
        {isSelf ? (
          <XStack>
            <Button
              label="Edit"
              variant="ghost"
              onPress={() => router.push("/welcome/favorites")}
            />
          </XStack>
        ) : null}
        <FavoriteRow heading="Five favorite movies" titles={favorites.movie} />
        <FavoriteRow heading="Five favorite shows" titles={favorites.tv} />
      </YStack>
      <YStack gap={16} role="region" aria-label="Recent reviews">
        <Heading fontSize={20}>Recent reviews</Heading>
        {reviews.length === 0 ? (
          <EmptyState title="No reviews yet" />
        ) : (
          reviews.map((r) => (
            <YStack key={r.id} gap={8}>
              <Button
                label={r.title.name}
                variant="ghost"
                onPress={() => router.push(titlePath(asTitle(r.title)))}
              />
              <ReviewCard
                author={author}
                date={watchedLabel(r.watched_on)}
                rating={r.rating}
                text={r.review ?? ""}
                spoiler={r.contains_spoilers}
                imported={r.source === "import"}
                likes={0}
                canLike={false}
              />
            </YStack>
          ))
        )}
      </YStack>
    </YStack>
  );
}

/** Everything a person logged, under month headers, with "Show more" for older entries. */
function DiaryTab({ userId, initial }: { userId: string; initial: DiaryEntry[] }) {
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
                onPress={() => router.push(titlePath(asTitle(log.title)))}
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
