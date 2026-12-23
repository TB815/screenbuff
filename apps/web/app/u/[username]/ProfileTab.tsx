"use client";

import { imageUrl, titlePath } from "@screenbuff/catalog";
import {
  autoBlurred,
  clearAutoSpoiler,
  type DiaryEntry,
  heldNotes,
  isBlurred,
  isHeld,
  mutedMatch,
  type TitleCard,
  watchedLabel,
} from "@screenbuff/db";
import { Body, EmptyState, Heading, Poster, ReviewCard } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { Grid } from "../../components/Content";
import { ShareButton } from "../../components/ShareButton";
import { ReportFlow, useMutedWords, type ReportSubject } from "../../components/safety";
import { BlockLink, TextLink } from "../../components/TextLink";
import { createClient } from "../../../lib/supabase/browser";

const asTitle = (t: TitleCard) => ({
  media_type: t.media_type as "movie" | "tv",
  tmdb_id: t.tmdb_id,
  name: t.name,
});

function FavoriteRow({
  heading,
  titles,
  username,
  media,
}: {
  heading: string;
  titles: TitleCard[];
  username: string;
  media: "movie" | "tv";
}) {
  return (
    <section aria-label={heading}>
      <YStack gap={12}>
        <Heading render="h2" fontSize={20}>
          {heading}
        </Heading>
        {titles.length === 0 ? (
          <Body color="$textMuted">None picked yet.</Body>
        ) : (
          <XStack gap={12} flexWrap="wrap">
            {titles.map((t) => (
              <BlockLink key={t.id} href={titlePath(asTitle(t))} label={t.name}>
                <Poster
                  title={t.name}
                  kind={t.media_type === "tv" ? "tv" : "film"}
                  imageUrl={imageUrl(t.poster_path, "w185")}
                  size="sm"
                />
              </BlockLink>
            ))}
          </XStack>
        )}
        {titles.length > 0 ? (
          <XStack>
            <ShareButton
              card={{ kind: "favorites", username, media }}
              path={`/u/${encodeURIComponent(username)}`}
              label={`Share favorite ${media === "movie" ? "movies" : "shows"}`}
            />
          </XStack>
        ) : null}
      </YStack>
    </section>
  );
}

/** Five Favorites (movies row, shows row) and recent reviews. Your own profile can edit favorites. */
export function ProfileTab({
  isSelf,
  author,
  username,
  supporter,
  signedIn,
  favorites,
  reviews,
}: {
  isSelf: boolean;
  author: string;
  /** Whose profile this is, without the @. */
  username: string;
  /** Shows the badge on their reviews. */
  supporter: boolean;
  signedIn: boolean;
  favorites: { movie: TitleCard[]; tv: TitleCard[] };
  reviews: DiaryEntry[];
}) {
  const router = useRouter();
  const mutedWords = useMutedWords(signedIn);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);
  return (
    <YStack gap={40}>
      <YStack gap={24}>
        {isSelf ? (
          <XStack>
            <TextLink href="/welcome/favorites">Edit</TextLink>
          </XStack>
        ) : null}
        <FavoriteRow
          heading="Five favorite movies"
          titles={favorites.movie}
          username={username}
          media="movie"
        />
        <FavoriteRow
          heading="Five favorite shows"
          titles={favorites.tv}
          username={username}
          media="tv"
        />
      </YStack>

      <section aria-label="Recent reviews">
        <YStack gap={16}>
          <Heading render="h2" fontSize={20}>
            Recent reviews
          </Heading>
          {reviews.length === 0 ? (
            <EmptyState title="No reviews yet" />
          ) : (
            <Grid>
              {reviews.map((r) => (
                <YStack key={r.id} gap={8}>
                  <TextLink href={titlePath(asTitle(r.title))} color="$text">
                    {r.title.name}
                  </TextLink>
                  <ReviewCard
                    author={author}
                    supporter={supporter}
                    date={watchedLabel(r.watched_on)}
                    rating={r.rating}
                    text={r.review ?? ""}
                    spoiler={isBlurred(r)}
                    onNotSpoiler={
                      isSelf && autoBlurred(r)
                        ? async () => {
                            await clearAutoSpoiler(createClient(), r.id);
                            router.refresh();
                          }
                        : undefined
                    }
                    imported={r.source === "import"}
                    href={isHeld(r.held) ? undefined : `/review/${r.id}`}
                    likes={0}
                    canLike={false}
                    mutedPhrase={mutedMatch(r.review ?? "", mutedWords)}
                    notes={heldNotes(r.held)}
                    onReport={
                      signedIn && !isSelf
                        ? () =>
                            setReporting({
                              target: { kind: "review", id: r.id },
                              authorName: author,
                              authorUsername: username,
                            })
                        : undefined
                    }
                  />
                </YStack>
              ))}
            </Grid>
          )}
        </YStack>
      </section>
      {reporting ? <ReportFlow subject={reporting} onClose={() => setReporting(null)} /> : null}
    </YStack>
  );
}
