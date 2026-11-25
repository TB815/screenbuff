import { track } from "@screenbuff/analytics";
import { imageUrl, personPath } from "@screenbuff/catalog";
import {
  ensureTitle,
  formatRating,
  getBestEpisodes,
  getMyLogsForTitle,
  getRatingSummary,
  getTitle,
  getTitleReviews,
  REVIEWS_PAGE_SIZE,
  type BestEpisode,
  type CreditWithPerson,
  type Log,
  type RatingSummary,
  type SeasonWithEpisodes,
  type TitleDetail,
  type TitleReview,
  type TitleRow,
} from "@screenbuff/db";
import {
  Badge,
  BestEpisodesList,
  Body,
  Button,
  EmptyState,
  episodeCode,
  fontFamilies,
  Heading,
  Poster,
  RatingDisplay,
  ReviewCard,
  Tabs,
  textLineHeight,
} from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { XStack, YStack } from "tamagui";
import { useAuth } from "../lib/auth";
import { loadCatalogItem, type Loaded } from "../lib/catalog-load";
import { ratingCountLabel, titleMetaLine, watchedLabel } from "../lib/format";
import { supabase } from "../lib/supabase";
import { Loading, NotFound, Unavailable } from "./LoadStates";
import { PressRow } from "./PressRow";
import { Scroller } from "./Scroller";
import { TopBar } from "./TopBar";

type MediaType = "movie" | "tv";

interface TitleData {
  title: TitleDetail;
  rating: RatingSummary | null;
  reviews: TitleReview[];
  bestEpisodes: BestEpisode[];
  /** The signed-in person's logs of this title (and its seasons), newest first. */
  myLogs: Log[];
}

/** Everything the screen shows, loaded the same way as the web's title page (titleRoute.tsx). */
async function loadTitleScreen(
  mediaType: MediaType,
  param: string | string[] | undefined,
  signedIn: boolean,
): Promise<Loaded<TitleData>> {
  const client = supabase();
  const loaded = await loadCatalogItem(
    param,
    (id) => getTitle(client, mediaType, id),
    (id) => ensureTitle(client, mediaType, id),
  );
  if (loaded.status !== "ok") return loaded;
  const title = loaded.data;
  try {
    const [rating, reviews, bestEpisodes, myLogs] = await Promise.all([
      getRatingSummary(client, title.id),
      getTitleReviews(client, title.id),
      mediaType === "tv" ? getBestEpisodes(client, title.id) : Promise.resolve<BestEpisode[]>([]),
      signedIn ? getMyLogsForTitle(client, title.id) : Promise.resolve<Log[]>([]),
    ]);
    return { status: "ok", data: { title, rating, reviews, bestEpisodes, myLogs } };
  } catch {
    return { status: "unavailable" };
  }
}

/** A movie or show screen (routes movie/[id] and tv/[id]), laid out like ui_kits/mobile/TitleScreen.jsx. */
export function TitleScreen({
  mediaType,
  param,
}: {
  mediaType: MediaType;
  /** The "{tmdbId}-{slug}" part of the link. */
  param: string | string[] | undefined;
}) {
  const { state } = useAuth();
  const signedIn = state.status === "ready" && state.signedIn;
  const [loaded, setLoaded] = useState<Loaded<TitleData> | null>(null);
  // Bumped by "Try again" to load once more.
  const [attempt, setAttempt] = useState(0);

  // Wait until we know whether someone is signed in, so the screen loads once, not twice.
  const authKnown = state.status !== "loading";

  useEffect(() => {
    if (!authKnown) return;
    // Only the newest load may fill the screen (signing in reloads it, for "You rated it").
    let stale = false;
    setLoaded(null);
    void loadTitleScreen(mediaType, param, signedIn).then((next) => {
      if (!stale) setLoaded(next);
    });
    return () => {
      stale = true;
    };
  }, [authKnown, mediaType, param, signedIn, attempt]);

  // Once per title shown, as on the web (a reload of the same title doesn't count again).
  const titleId = loaded?.status === "ok" ? loaded.data.title.id : null;
  const tracked = useRef<number | null>(null);
  useEffect(() => {
    if (titleId === null || tracked.current === titleId) return;
    tracked.current = titleId;
    track("title_viewed", { media_type: mediaType });
  }, [titleId, mediaType]);

  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? (
        <Unavailable onRetry={() => setAttempt((n) => n + 1)} />
      ) : null}
      {loaded?.status === "ok" ? <TitleBody data={loaded.data} signedIn={signedIn} /> : null}
    </Scroller>
  );
}

function TitleBody({ data, signedIn }: { data: TitleData; signedIn: boolean }) {
  const router = useRouter();
  const { title, rating, bestEpisodes, myLogs } = data;
  const tv = title.media_type === "tv";
  const tabs = tv ? ["Reviews", "Episodes", "Cast"] : ["Reviews", "Cast", "Details"];
  const [tab, setTab] = useState("Reviews");

  // "You rated it 4.5" shows your latest rating of the whole title (not a single season).
  const latest = myLogs.find((log) => log.kind !== "season") ?? null;
  const myRating = latest?.rating ?? null;

  function openLog() {
    // Signed-out visitors sign in first. Logging itself arrives with the log sheet.
    if (!signedIn) router.push("/sign-in");
  }

  const meta = titleMetaLine(title);
  const average = rating ? Number(rating.average) : null;
  const trailer = title.trailer_youtube_key
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(title.trailer_youtube_key)}`
    : null;

  return (
    <YStack gap={24}>
      <XStack gap={16} alignItems="flex-end">
        <Poster
          title={title.name}
          kind={tv ? "tv" : "film"}
          imageUrl={imageUrl(title.poster_path, "w342")}
          size="md"
        />
        <YStack flex={1} minWidth={0} gap={8} alignItems="flex-start">
          <Badge kind={tv ? "tv" : "film"} />
          <Heading fontSize={28} lineHeight={textLineHeight(30)} letterSpacing={-0.5}>
            {title.name}
          </Heading>
          {meta ? (
            <Body color="$textMuted" fontSize={13}>
              {meta}
            </Body>
          ) : null}
          <RatingDisplay
            value={average}
            showValue
            count={ratingCountLabel(rating?.total ?? 0)}
            size={16}
          />
        </YStack>
      </XStack>

      <YStack gap={8}>
        <Button
          label={myRating !== null ? `You rated it ${formatRating(myRating)}` : "Log it"}
          variant={myRating !== null ? "secondary" : "primary"}
          onPress={openLog}
        />
        {trailer ? (
          <Button
            label="Watch the trailer"
            variant="ghost"
            onPress={() => void Linking.openURL(trailer)}
          />
        ) : null}
      </YStack>

      {title.overview ? <Body color="$textSoft">{title.overview}</Body> : null}

      {/* Always shown on a show, so "No Top 5s yet" invites the first pick (as in the UI kit). */}
      {tv ? (
        <BestEpisodesList
          show={title.name}
          total={bestEpisodes[0]?.lists_total ?? 0}
          episodes={bestEpisodes.map((e) => ({
            title: e.name,
            code: episodeCode(e.season_number, e.episode_number),
            share: Number(e.share),
          }))}
        />
      ) : null}

      <YStack gap={20}>
        <Tabs items={tabs} value={tab} onChange={setTab} />
        {tab === "Reviews" ? (
          <ReviewsTab titleId={title.id} initial={data.reviews} signedIn={signedIn} />
        ) : null}
        {tab === "Cast" ? <CastTab credits={title.credits} /> : null}
        {tab === "Episodes" ? <EpisodesList seasons={title.seasons} /> : null}
        {tab === "Details" ? <DetailsTab title={title} /> : null}
      </YStack>
    </YStack>
  );
}

/**
 * Reviews, most liked first, 20 at a time. Signed out, the heart goes to sign-in (as on the
 * web); liking from the app arrives with logging.
 */
function ReviewsTab({
  titleId,
  initial,
  signedIn,
}: {
  titleId: number;
  initial: TitleReview[];
  signedIn: boolean;
}) {
  const router = useRouter();
  const [reviews, setReviews] = useState(initial);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initial.length === REVIEWS_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function showMore() {
    setLoading(true);
    setFailed(false);
    try {
      const next = await getTitleReviews(supabase(), titleId, page + 1);
      // A review can move between pages while we read them (new likes), so skip repeats.
      setReviews((current) => {
        const seen = new Set(current.map((r) => r.log_id));
        return [...current, ...next.filter((r) => !seen.has(r.log_id))];
      });
      setPage(page + 1);
      setHasMore(next.length === REVIEWS_PAGE_SIZE);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  if (reviews.length === 0) {
    return <EmptyState title="No reviews yet">Be the first to say what you thought.</EmptyState>;
  }
  return (
    <YStack gap={16}>
      {reviews.map((r) => (
        <ReviewCard
          key={r.log_id}
          author={r.display_name || `@${r.username}`}
          avatarUrl={r.avatar_url}
          date={watchedLabel(r.watched_on)}
          rating={r.rating}
          text={r.review}
          spoiler={r.contains_spoilers}
          imported={r.source === "import"}
          likes={r.like_count}
          liked={r.liked_by_me}
          canLike={!signedIn}
          onLike={() => router.push("/sign-in")}
        />
      ))}
      {failed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t load more reviews. Try again.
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

function CreditRow({ credit }: { credit: CreditWithPerson }) {
  const router = useRouter();
  return (
    <PressRow
      gap={8}
      wrap
      role="link"
      label={credit.role ? `${credit.person.name}, ${credit.role}` : credit.person.name}
      onPress={() => router.push(personPath(credit.person))}
    >
      <Body color="$text" fontWeight="600">
        {credit.person.name}
      </Body>
      {credit.role ? <Body color="$textMuted">{credit.role}</Body> : null}
    </PressRow>
  );
}

/** Cast in billing order, then the crew. Each name opens that person's screen. */
function CastTab({ credits }: { credits: CreditWithPerson[] }) {
  const cast = credits.filter((c) => c.kind === "cast");
  const crew = credits.filter((c) => c.kind === "crew");
  if (credits.length === 0) return <EmptyState title="No cast or crew listed yet" />;
  return (
    <YStack gap={24}>
      {[
        { label: "Cast", list: cast },
        { label: "Crew", list: crew },
      ]
        .filter((group) => group.list.length > 0)
        .map((group) => (
          <YStack key={group.label} gap={4}>
            <Heading fontSize={20}>{group.label}</Heading>
            {group.list.map((c) => (
              <CreditRow key={`${c.person.id}:${c.role}`} credit={c} />
            ))}
          </YStack>
        ))}
    </YStack>
  );
}

/** A show's seasons and episodes. Checking episodes off arrives with logging. */
function EpisodesList({ seasons }: { seasons: SeasonWithEpisodes[] }) {
  if (seasons.length === 0) return <EmptyState title="No episodes listed yet" />;
  return (
    <YStack gap={28}>
      {seasons.map((season) => {
        const label = season.name || `Season ${season.season_number}`;
        return (
          <YStack key={season.id} gap={4} role="region" aria-label={label}>
            <Heading fontSize={20}>{label}</Heading>
            {season.episodes.map((ep) => (
              <XStack
                key={ep.id}
                gap={14}
                minHeight={44}
                alignItems="center"
                borderBottomWidth={1}
                borderBottomColor="$border"
              >
                <Body color="$textMuted" width={64} fontFamily={fontFamilies.mono} fontSize={13}>
                  {episodeCode(ep.season_number, ep.episode_number)}
                </Body>
                <Body flex={1}>{ep.name || `Episode ${ep.episode_number}`}</Body>
                {ep.air_date ? (
                  <Body color="$textMuted" fontSize={13}>
                    {ep.air_date}
                  </Body>
                ) : null}
              </XStack>
            ))}
          </YStack>
        );
      })}
    </YStack>
  );
}

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The film's facts, the same rows as the web's Details tab. */
function DetailsTab({ title }: { title: TitleRow }) {
  const rows: [string, string | null][] = [
    [
      "Original title",
      title.original_name && title.original_name !== title.name ? title.original_name : null,
    ],
    ["Genres", title.genres.length > 0 ? title.genres.join(", ") : null],
    ["Released", title.release_date],
    ["Status", title.status],
    ["Language", title.original_language ? languageName(title.original_language) : null],
    ["Budget", title.budget ? usd(title.budget) : null],
    ["Box office", title.revenue ? usd(title.revenue) : null],
  ];
  const shown = rows.filter((row): row is [string, string] => row[1] !== null);
  if (shown.length === 0) return <Body color="$textMuted">No details yet.</Body>;
  return (
    <YStack gap={10}>
      {shown.map(([label, value]) => (
        <XStack key={label} gap={16}>
          <Body color="$textMuted" width={120} flexShrink={0}>
            {label}
          </Body>
          <Body flex={1}>{value}</Body>
        </XStack>
      ))}
    </YStack>
  );
}
