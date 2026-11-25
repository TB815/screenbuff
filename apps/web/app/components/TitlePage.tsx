"use client";

import { track } from "@screenbuff/analytics";
import { imageUrl } from "@screenbuff/catalog";
import {
  formatRating,
  type BestEpisode,
  type RatingSummary,
  type TitleDetail,
  type TitleReview,
} from "@screenbuff/db";
import {
  Badge,
  BestEpisodesList,
  Body,
  Button,
  episodeCode,
  Heading,
  Poster,
  Tabs,
  textLineHeight,
} from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { titleMetaLine } from "../../lib/format";
import { Content, Grid } from "./Content";
import { TextLink } from "./TextLink";
import { CastTab } from "./title/CastTab";
import { CommunityRating } from "./title/CommunityRating";
import { DetailsTab } from "./title/DetailsTab";
import { ReviewsTab } from "./title/ReviewsTab";
import { SeasonsTab } from "./title/SeasonsTab";

export interface TitlePageProps {
  title: TitleDetail;
  rating: RatingSummary | null;
  reviews: TitleReview[];
  bestEpisodes: BestEpisode[];
  signedIn: boolean;
  /** The signed-in person's latest rating of this title, if they've logged it. */
  myRating: number | null;
}

/** A movie or show page, laid out like the web UI kit's title page. */
export function TitlePage({
  title,
  rating,
  reviews,
  bestEpisodes,
  signedIn,
  myRating,
}: TitlePageProps) {
  const router = useRouter();
  const tv = title.media_type === "tv";
  const tabs = tv ? ["Reviews", "Episodes", "Cast"] : ["Reviews", "Cast", "Details"];
  const [tab, setTab] = useState("Reviews");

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
              onPress={() => {
                // Signed-out visitors sign in first. For signed-in people the log dialog opens
                // here; it is added with logging.
                if (!signedIn) router.push("/sign-in");
              }}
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
              <BestEpisodesList
                show={title.name}
                total={bestEpisodes[0]?.lists_total ?? 0}
                episodes={bestEpisodes.map((e) => ({
                  title: e.name,
                  code: episodeCode(e.season_number, e.episode_number),
                  share: Number(e.share),
                }))}
              />
            </Grid>
          ) : null}

          <YStack gap={24}>
            <Tabs items={tabs} value={tab} onChange={setTab} />
            {tab === "Reviews" ? <ReviewsTab titleId={title.id} initial={reviews} /> : null}
            {tab === "Cast" ? <CastTab credits={title.credits} /> : null}
            {tab === "Episodes" ? <SeasonsTab seasons={title.seasons} /> : null}
            {tab === "Details" ? <DetailsTab title={title} /> : null}
          </YStack>
        </YStack>
      </div>
    </Content>
  );
}
