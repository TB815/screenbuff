"use client";

import { track } from "@screenbuff/analytics";
import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  formatRating,
  myTitleLogs,
  seasonLogFor,
  showsTop5Coach,
  top5EditorPicks,
  type BestEpisode,
  type Log,
  type myWaitingReviews,
  type RatingSummary,
  type SeasonWithEpisodes,
  type TitleCard,
  type TitleDetail,
  type TitleReview,
  type Top5Row,
  type WhereToWatchRow,
  titleMetaLine,
  whereToWatchGroups,
} from "@screenbuff/db";
import {
  Badge,
  BestEpisodesList,
  Body,
  Button,
  episodeCode,
  Heading,
  Poster,
  PosterRow,
  Tabs,
  textLineHeight,
  WhereToWatch,
} from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { Content, Grid } from "./Content";
import { EpisodesTab } from "./EpisodesTab";
import { LogDialog } from "./LogDialog";
import { TextLink } from "./TextLink";
import { CastTab } from "./title/CastTab";
import { CommunityRating } from "./title/CommunityRating";
import { DetailsTab } from "./title/DetailsTab";
import { ListActions } from "./title/ListActions";
import { MyTop5 } from "./title/MyTop5";
import { ReviewsTab } from "./title/ReviewsTab";
import { Top5Dialog } from "./Top5Dialog";

export interface TitlePageProps {
  title: TitleDetail;
  rating: RatingSummary | null;
  reviews: TitleReview[];
  /** Your own reviews of it that others can't see yet (myWaitingReviews). */
  waitingReviews: ReturnType<typeof myWaitingReviews>;
  bestEpisodes: BestEpisode[];
  /** The signed-in person, or null. */
  viewerId: string | null;
  /** The signed-in person's logs of this title (and its seasons), newest first. */
  myLogs: Log[];
  /** Their Top 5 for this show, in rank order. */
  myTop5: Top5Row[];
  /** Episodes of this show they've checked off. */
  watchedEpisodeIds: number[];
  /** Whether it is on their watchlist. */
  onWatchlist: boolean;
  /** Similar titles for the "More like this" row (empty hides it). */
  moreLikeThis: TitleCard[];
  /** Where it streams, rents or sells in the US (empty shows "Not streaming right now."). */
  whereToWatch: WhereToWatchRow[];
}

type Logging = { kind: "movie" | "show" } | { kind: "season"; season: SeasonWithEpisodes };

// The "Pick your Top 5" tip shows once per browser.
const COACH_KEY = "screenbuff.coach.top5";
function coachSeen(): boolean {
  try {
    return window.localStorage.getItem(COACH_KEY) === "1";
  } catch {
    return false;
  }
}
function markCoachSeen() {
  try {
    window.localStorage.setItem(COACH_KEY, "1");
  } catch {
    // Private browsing: the tip may show again, which is fine.
  }
}

/** A movie or show page, laid out like the web UI kit's title page. */
export function TitlePage({
  title,
  rating,
  reviews,
  waitingReviews,
  bestEpisodes,
  viewerId,
  myLogs,
  myTop5,
  watchedEpisodeIds,
  onWatchlist,
  moreLikeThis,
  whereToWatch,
}: TitlePageProps) {
  const router = useRouter();
  const tv = title.media_type === "tv";
  const tabs = tv ? ["Reviews", "Episodes", "Cast"] : ["Reviews", "Cast", "Details"];
  const [tab, setTab] = useState("Reviews");
  const [logging, setLogging] = useState<Logging | null>(null);
  const [pickingTop5, setPickingTop5] = useState(false);
  const [coach, setCoach] = useState(false);
  const signedIn = viewerId !== null;

  // "You rated it 4.5" shows your latest rating of the whole title (not a single season).
  const { latest, myRating, showLog } = myTitleLogs(myLogs, tv);
  const top5 = top5EditorPicks(title.seasons, myTop5, episodeCode);

  function openLog() {
    // Signed-out visitors sign in first.
    if (!signedIn) router.push("/sign-in");
    else setLogging({ kind: tv ? "show" : "movie" });
  }

  function onSaved(log: Log, created: boolean) {
    setLogging(null);
    // Right after your first rating of a show, point at the Top 5.
    if (showsTop5Coach(log, created, top5.length, coachSeen())) setCoach(true);
    router.refresh();
  }

  useEffect(() => {
    track("title_viewed", { media_type: title.media_type });
  }, [title.media_type, title.id]);

  const meta = titleMetaLine(title);
  const trailer = title.trailer_youtube_key
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(title.trailer_youtube_key)}`
    : null;

  return (
    <Content>
      <div style={{ display: "flex", gap: 40, alignItems: "flex-start", flexWrap: "wrap" }}>
        <YStack width={240} maxWidth="100%" gap={16} alignItems="center">
          <Poster
            title={title.name}
            kind={tv ? "tv" : "film"}
            imageUrl={imageUrl(title.poster_path, "w500")}
            size="lg"
            tilt={-2}
          />
          <YStack width="100%" marginTop={8} gap={8}>
            <Button
              label={myRating !== null ? `You rated it ${formatRating(myRating)}` : "Log it"}
              variant={myRating !== null ? "secondary" : "primary"}
              onPress={openLog}
            />
            <ListActions
              titleId={title.id}
              mediaType={tv ? "tv" : "movie"}
              signedIn={signedIn}
              onWatchlist={onWatchlist}
              myLogs={myLogs}
            />
            {trailer ? (
              <XStack justifyContent="center" paddingVertical={8}>
                <TextLink href={trailer} external>
                  Watch the trailer
                </TextLink>
              </XStack>
            ) : null}
          </YStack>
        </YStack>

        <YStack flex={1} minWidth={280} gap={32}>
          <div style={{ display: "flex", gap: 32, alignItems: "flex-end", flexWrap: "wrap" }}>
            <YStack flex={1} minWidth={260} gap={12} alignItems="flex-start">
              <Badge kind={tv ? "tv" : "film"} />
              <Heading
                render="h1"
                fontSize={56}
                lineHeight={textLineHeight(58)}
                letterSpacing={-1.7}
              >
                {title.name}
              </Heading>
              {meta ? <Body color="$textMuted">{meta}</Body> : null}
              {title.overview ? (
                <Body color="$textSoft" maxWidth={640}>
                  {title.overview}
                </Body>
              ) : null}
            </YStack>
            <CommunityRating rating={rating} />
          </div>

          {tv && bestEpisodes.length > 0 ? (
            <Grid>
              <YStack gap={12}>
                <BestEpisodesList
                  show={title.name}
                  total={bestEpisodes[0]?.lists_total ?? 0}
                  episodes={bestEpisodes.map((e) => ({
                    title: e.name,
                    code: episodeCode(e.season_number, e.episode_number),
                    share: Number(e.share),
                  }))}
                />
                <TextLink
                  href={`${titlePath({ media_type: "tv", tmdb_id: title.tmdb_id, name: title.name })}/best-episodes`}
                >
                  See the full fan ranking
                </TextLink>
              </YStack>
            </Grid>
          ) : null}

          {showLog ? (
            <MyTop5
              show={title.name}
              picks={top5}
              coach={coach}
              onDismissCoach={() => {
                markCoachSeen();
                setCoach(false);
              }}
              share={{
                logId: showLog.id,
                path: titlePath({ media_type: "tv", tmdb_id: title.tmdb_id, name: title.name }),
              }}
              onEdit={() => {
                if (coach) {
                  markCoachSeen();
                  setCoach(false);
                }
                setPickingTop5(true);
              }}
            />
          ) : null}

          <WhereToWatch {...whereToWatchGroups(whereToWatch)} />

          <YStack gap={24}>
            <Tabs items={tabs} value={tab} onChange={setTab} />
            {tab === "Reviews" ? (
              <ReviewsTab
                titleId={title.id}
                initial={reviews}
                waiting={waitingReviews}
                viewerId={viewerId}
              />
            ) : null}
            {tab === "Cast" ? <CastTab credits={title.credits} /> : null}
            {tab === "Episodes" ? (
              <EpisodesTab
                seasons={title.seasons}
                signedIn={signedIn}
                watched={watchedEpisodeIds}
                onReviewSeason={(season) => setLogging({ kind: "season", season })}
              />
            ) : null}
            {tab === "Details" ? <DetailsTab title={title} /> : null}
          </YStack>
        </YStack>
      </div>

      {moreLikeThis.length > 0 ? (
        <section aria-label="More like this" style={{ marginTop: 48 }}>
          <PosterRow
            title="More like this"
            items={moreLikeThis.map((t) => {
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
        </section>
      ) : null}

      {logging ? (
        <LogDialog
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
          onSaved={onSaved}
        />
      ) : null}
      {pickingTop5 ? (
        <Top5Dialog
          show={title}
          seasons={title.seasons}
          initial={top5}
          onClose={() => setPickingTop5(false)}
          onSaved={() => {
            setPickingTop5(false);
            router.refresh();
          }}
        />
      ) : null}
    </Content>
  );
}
