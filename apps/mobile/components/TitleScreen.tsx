import { track } from "@screenbuff/analytics";
import { imageUrl, personPath, titlePath } from "@screenbuff/catalog";
import {
  clearAutoSpoiler,
  formatRating,
  getBestEpisodes,
  getMyEpisodeWatches,
  getMoreLikeThis,
  getWhereToWatch,
  getMyLogsForTitle,
  getMyProfile,
  getTop5,
  heldNotes,
  isHeld,
  likeReview,
  mutedMatch,
  myMarkedReviews,
  myTitleLogs,
  seasonLogFor,
  showsTop5Coach,
  top5EditorPicks,
  unlikeReview,
  withLike,
  withMyReviews,
  getRatingSummary,
  getTitleReviews,
  isOnWatchlist,
  loadTitle,
  ratingCountLabel,
  REVIEWS_PAGE_SIZE,
  titleMetaLine,
  watchedLabel,
  type BestEpisode,
  type CreditWithPerson,
  type Loaded,
  type Log,
  type RatingSummary,
  type SeasonWithEpisodes,
  type TitleCard,
  type TitleDetail,
  type TitleReview,
  type TitleRow,
  type UserRow,
  type Top5Row,
  type WhereToWatchRow,
  whereToWatchGroups,
} from "@screenbuff/db";
import {
  Badge,
  BestEpisodesList,
  Body,
  Button,
  CoachMark,
  EmptyState,
  episodeCode,
  Heading,
  Poster,
  PosterRow,
  RatingDisplay,
  ReviewCard,
  Tabs,
  textLineHeight,
  Top5List,
  WhereToWatch,
} from "@screenbuff/ui";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking } from "react-native";
import { XStack, YStack } from "tamagui";
import { useAuth } from "../lib/auth";
import { coachSeen, markCoachSeen } from "../lib/coach";
import { withSavedLog } from "../lib/saved-edits";
import { supabase } from "../lib/supabase";
import { EpisodesTab } from "./EpisodesTab";
import { ListActions } from "./ListActions";
import { Loading, NotFound, Unavailable } from "./LoadStates";
import { LogSheet } from "./LogSheet";
import { PressRow } from "./PressRow";
import { ReportFlow, useMutedWords, type ReportSubject } from "./safety";
import { Scroller } from "./Scroller";
import { ShareButton } from "./ShareButton";
import { TopBar } from "./TopBar";

type MediaType = "movie" | "tv";

interface TitleData {
  title: TitleDetail;
  rating: RatingSummary | null;
  reviews: TitleReview[];
  bestEpisodes: BestEpisode[];
  /** The signed-in person's logs of this title (and its seasons), newest first. */
  myLogs: Log[];
  /** They, beside a review of theirs that is being checked. Null when it isn't needed or didn't load. */
  me: UserRow | null;
  /** Their Top 5 for this show, in rank order. */
  myTop5: Top5Row[];
  /** Episodes of this show they've checked off. */
  watchedEpisodeIds: number[];
  /** Whether it is on their watchlist. */
  onWatchlist: boolean;
  /** Titles with a similar feel (empty when they couldn't load). */
  moreLikeThis: TitleCard[];
  /** Where it streams, rents or sells in the US (empty shows "Not streaming right now."). */
  whereToWatch: WhereToWatchRow[];
}

/** Everything the screen shows, loaded the same way as the web's title page (titleRoute.tsx). */
async function loadTitleScreen(
  mediaType: MediaType,
  param: string | string[] | undefined,
  viewerId: string | null,
): Promise<Loaded<TitleData>> {
  const client = supabase();
  const signedIn = viewerId !== null;
  const loaded = await loadTitle(client, mediaType, param);
  if (loaded.status !== "ok") return loaded;
  const title = loaded.data;
  try {
    const [rating, reviews, bestEpisodes, myLogs] = await Promise.all([
      getRatingSummary(client, title.id),
      getTitleReviews(client, title.id),
      mediaType === "tv" ? getBestEpisodes(client, title.id) : Promise.resolve<BestEpisode[]>([]),
      signedIn ? getMyLogsForTitle(client, title.id) : Promise.resolve<Log[]>([]),
    ]);
    const { showLog } = myTitleLogs(myLogs, mediaType === "tv");
    const [myTop5, watched, onWatchlist, moreLikeThis, whereToWatch, me] = await Promise.all([
      showLog ? getTop5(client, showLog.id) : Promise.resolve<Top5Row[]>([]),
      signedIn && mediaType === "tv"
        ? getMyEpisodeWatches(client, title.id)
        : Promise.resolve(new Set<number>()),
      signedIn ? isOnWatchlist(client, title.id) : Promise.resolve(false),
      // A failure here only hides the More like this row.
      getMoreLikeThis(client, title.id).catch((): TitleCard[] => []),
      // Where to watch is extra too: failing shows "Not streaming right now.".
      getWhereToWatch(client, title.id).catch((): WhereToWatchRow[] => []),
      // Only for the name on a review others can't see yet; without it, it says @username.
      myLogs.some((log) => log.held) ? getMyProfile(client).catch(() => null) : null,
    ]);
    return {
      status: "ok",
      data: {
        title,
        rating,
        reviews,
        bestEpisodes,
        myLogs,
        me,
        myTop5,
        watchedEpisodeIds: [...watched],
        onWatchlist,
        moreLikeThis,
        whereToWatch,
      },
    };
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
  const viewerId = state.status === "ready" ? state.userId : null;
  const username = state.status === "ready" ? state.username : null;
  const [loaded, setLoaded] = useState<Loaded<TitleData> | null>(null);
  // Bumped by "Try again" to load once more.
  const [attempt, setAttempt] = useState(0);
  // Counts loads: only the newest may fill the screen.
  const run = useRef(0);

  // Wait until we know whether someone is signed in, so the screen loads once, not twice.
  const authKnown = state.status !== "loading";

  useEffect(() => {
    if (!authKnown) return;
    // Signing in loads it again, for "You rated it". Loaded per person: it has their own words.
    const mine = ++run.current;
    setLoaded(null);
    void loadTitleScreen(mediaType, param, viewerId).then((next) => {
      if (mine === run.current) setLoaded(next);
    });
    return () => {
      run.current++;
    };
  }, [authKnown, mediaType, param, viewerId, attempt]);

  // After logging, or coming back from the Top 5 editor: load again without the skeleton, so
  // the screen (and the tab you were on) stays put while it refreshes.
  const reload = useCallback(() => {
    const mine = ++run.current;
    void loadTitleScreen(mediaType, param, viewerId).then((next) => {
      if (mine !== run.current) return;
      // Keep what's showing if this fails.
      setLoaded((current) => (next.status === "ok" || !current ? next : current));
    });
  }, [mediaType, param, viewerId]);
  // What was just saved shows at once, so its form opens with it even if loading again fails.
  const onLogged = useCallback(
    (log: Log) => {
      setLoaded((current) =>
        current?.status === "ok"
          ? {
              status: "ok",
              data: { ...current.data, myLogs: withSavedLog(current.data.myLogs, log) },
            }
          : current,
      );
      reload();
    },
    [reload],
  );
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      // The first focus is the first load above.
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );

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
      {loaded?.status === "ok" ? (
        <TitleBody
          data={loaded.data}
          viewerId={viewerId}
          username={username}
          onChanged={reload}
          onLogged={onLogged}
        />
      ) : null}
    </Scroller>
  );
}

type Logging = { kind: "movie" | "show" } | { kind: "season"; season: SeasonWithEpisodes };

function TitleBody({
  data,
  viewerId,
  username,
  onChanged,
  onLogged,
}: {
  data: TitleData;
  /** The signed-in person, or null. */
  viewerId: string | null;
  username: string | null;
  /** Something was saved here: load the screen again. */
  onChanged(): void;
  /** A log was saved: show it, and load the screen again. */
  onLogged(log: Log): void;
}) {
  const router = useRouter();
  const signedIn = viewerId !== null;
  const { title, rating, bestEpisodes, myLogs } = data;
  const tv = title.media_type === "tv";
  const tabs = tv ? ["Reviews", "Episodes", "Cast"] : ["Reviews", "Cast", "Details"];
  const [tab, setTab] = useState("Reviews");
  const [logging, setLogging] = useState<Logging | null>(null);
  const [coach, setCoach] = useState(false);

  // "You rated it 4.5" shows your latest rating of the whole title (not a single season).
  const { latest, myRating, showLog } = myTitleLogs(myLogs, tv);
  const top5 = top5EditorPicks(title.seasons, data.myTop5, episodeCode);

  function openLog() {
    // Signed-out visitors sign in first.
    if (!signedIn) router.push("/sign-in");
    else setLogging({ kind: tv ? "show" : "movie" });
  }

  async function onSaved(log: Log, created: boolean) {
    setLogging(null);
    onLogged(log);
    // Right after your first rating of a show, point at the Top 5.
    if (showsTop5Coach(log, created, top5.length, await coachSeen())) setCoach(true);
  }

  function editTop5() {
    if (coach) {
      markCoachSeen();
      setCoach(false);
    }
    // The editor's link ends with the show's own "{tmdbId}-{slug}".
    const path = titlePath({ media_type: "tv", tmdb_id: title.tmdb_id, name: title.name });
    router.push(path.replace(/^\/tv\//, "/top5/") as Href);
  }

  // A name of theirs that is being checked isn't in `me`, so like to anyone else they are @username.
  const me = data.me ?? { id: viewerId ?? "", username, display_name: null, avatar_url: null };
  const mine = myMarkedReviews(myLogs, me);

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
        <ListActions data={data} signedIn={signedIn} onChanged={onChanged} />
        {trailer ? (
          <Button
            label="Watch the trailer"
            variant="ghost"
            onPress={() => void Linking.openURL(trailer)}
          />
        ) : null}
      </YStack>

      {/* Right under the button, so the tip is on screen as soon as the sheet closes. */}
      {showLog ? (
        <YStack gap={12}>
          <Heading fontSize={20}>Your Top 5</Heading>
          {top5.length > 0 ? (
            <Top5List
              show={title.name}
              episodes={top5.map((p) => ({
                title: p.title,
                code: p.code,
                note: p.note,
                notes: heldNotes(p.held),
              }))}
            />
          ) : null}
          {top5.length > 0 ? (
            <XStack>
              <ShareButton
                card={{ kind: "top5", logId: showLog.id }}
                path={titlePath({ media_type: "tv", tmdb_id: title.tmdb_id, name: title.name })}
                label="Share your Top 5"
              />
            </XStack>
          ) : null}
          <Button
            label={top5.length > 0 ? "Edit your Top 5" : "Pick your Top 5"}
            variant={top5.length > 0 ? "secondary" : "primary"}
            onPress={editTop5}
          />
          {coach ? (
            <CoachMark
              title="Pick your Top 5"
              onDismiss={() => {
                markCoachSeen();
                setCoach(false);
              }}
            >
              You just rated a show. Rank your five favorite episodes and see how fans voted.
            </CoachMark>
          ) : null}
        </YStack>
      ) : null}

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

      <WhereToWatch {...whereToWatchGroups(data.whereToWatch)} />

      <YStack gap={20}>
        <Tabs items={tabs} value={tab} onChange={setTab} />
        {tab === "Reviews" ? (
          <ReviewsTab
            titleId={title.id}
            initial={data.reviews}
            mine={mine}
            viewerId={viewerId}
            onChanged={onChanged}
          />
        ) : null}
        {tab === "Cast" ? <CastTab credits={title.credits} /> : null}
        {tab === "Episodes" ? (
          <EpisodesTab
            seasons={title.seasons}
            signedIn={signedIn}
            watched={data.watchedEpisodeIds}
            onReviewSeason={(season) => setLogging({ kind: "season", season })}
          />
        ) : null}
        {tab === "Details" ? <DetailsTab title={title} /> : null}
      </YStack>

      {data.moreLikeThis.length > 0 ? (
        <PosterRow
          title="More like this"
          items={data.moreLikeThis.map((t) => {
            const media = t.media_type === "tv" ? "tv" : "movie";
            return {
              key: `${t.media_type}:${t.tmdb_id}`,
              title: t.name,
              kind: media === "tv" ? "tv" : "film",
              imageUrl: imageUrl(t.poster_path, "w342"),
              onPress: () => {
                track("pick_tapped", { row: "more_like_this", media });
                router.push(titlePath({ media_type: media, tmdb_id: t.tmdb_id, name: t.name }));
              },
            };
          })}
        />
      ) : null}

      {logging ? (
        <LogSheet
          title={title}
          kind={logging.kind}
          season={logging.kind === "season" ? logging.season : undefined}
          existing={
            logging.kind === "season"
              ? seasonLogFor(myLogs, logging.season.id)
              : logging.kind === "show"
                ? showLog
                : null
          }
          previous={logging.kind === "movie" ? latest : null}
          onClose={() => setLogging(null)}
          onSaved={(log, created) => void onSaved(log, created)}
        />
      ) : null}
    </YStack>
  );
}

/**
 * Reviews, most liked first, 20 at a time. You can like other people's reviews (signed out,
 * the heart goes to sign-in, as on the web); your own have no like button. A review of yours that is
 * still being checked comes first: only you can see it.
 */
function ReviewsTab({
  titleId,
  initial,
  mine,
  viewerId,
  onChanged,
}: {
  titleId: number;
  initial: TitleReview[];
  mine: ReturnType<typeof myMarkedReviews>;
  viewerId: string | null;
  /** Someone was muted or blocked: load the screen again. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [reviews, setReviews] = useState(initial);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initial.length === REVIEWS_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [likeFailed, setLikeFailed] = useState(false);
  const mutedWords = useMutedWords(viewerId !== null);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);

  // A fresh first page (after you log or edit something) starts the list over.
  useEffect(() => {
    setReviews(initial);
    setPage(0);
    setHasMore(initial.length === REVIEWS_PAGE_SIZE);
  }, [initial]);

  async function toggleLike(review: TitleReview) {
    if (!viewerId) {
      router.push("/sign-in");
      return;
    }
    const like = !review.liked_by_me;
    const update = (liked: boolean) =>
      setReviews((current) => withLike(current, review.log_id, liked));
    update(like);
    setLikeFailed(false);
    try {
      const client = supabase();
      if (like) await likeReview(client, review.log_id);
      else await unlikeReview(client, review.log_id);
      if (like) track("review_liked");
    } catch {
      update(!like);
      setLikeFailed(true);
    }
  }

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

  const shown = withMyReviews(reviews, mine);
  if (shown.length === 0) {
    return <EmptyState title="No reviews yet">Be the first to say what you thought.</EmptyState>;
  }
  return (
    <YStack gap={16}>
      {shown.map((r) => (
        <ReviewCard
          key={r.log_id}
          author={r.display_name || `@${r.username}`}
          avatarUrl={r.avatar_url}
          supporter={r.supporter}
          date={watchedLabel(r.watched_on)}
          rating={r.rating}
          text={r.review}
          spoiler={r.contains_spoilers}
          onNotSpoiler={
            r.auto_blurred
              ? async () => {
                  await clearAutoSpoiler(supabase(), r.log_id);
                  onChanged();
                }
              : undefined
          }
          imported={r.source === "import"}
          // Nobody can comment on it until it's checked.
          href={isHeld(r.held) ? undefined : `/review/${r.log_id}`}
          onOpen={() => router.push(`/review/${r.log_id}`)}
          likes={r.like_count}
          liked={r.liked_by_me}
          canLike={r.user_id !== viewerId}
          onLike={() => void toggleLike(r)}
          mutedPhrase={mutedMatch(r.review, mutedWords)}
          notes={heldNotes(r.held)}
          onReport={
            viewerId && r.user_id !== viewerId
              ? () =>
                  setReporting({
                    target: { kind: "review", id: r.log_id },
                    authorName: r.display_name || `@${r.username}`,
                    authorUsername: r.username,
                  })
              : undefined
          }
        />
      ))}
      {reporting ? (
        <ReportFlow subject={reporting} onClose={() => setReporting(null)} onChanged={onChanged} />
      ) : null}
      {likeFailed ? (
        <Body role="alert" color="$danger">
          We couldn&apos;t save that like. Try again.
        </Body>
      ) : null}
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
