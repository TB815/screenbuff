import { imageUrl } from "@screenbuff/catalog";
import {
  autoBlurred,
  clearAutoSpoiler,
  heldNotes,
  isBlurred,
  isHeld,
  mutedMatch,
  watchedLabel,
  type DiaryEntry,
  type TitleCard,
} from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, Poster, ReviewCard } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { titleLink } from "../../lib/titleLink";
import { ReportFlow, useMutedWords, type ReportSubject } from "../safety";
import { ShareButton } from "../ShareButton";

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
              onPress={() => router.push(titleLink(t))}
            />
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
  onChanged,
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
  /** Someone was muted or blocked, or a review was uncovered: load the profile again. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const mutedWords = useMutedWords(signedIn);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);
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
                onPress={() => router.push(titleLink(r.title))}
              />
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
                        await clearAutoSpoiler(supabase(), r.id);
                        onChanged();
                      }
                    : undefined
                }
                imported={r.source === "import"}
                href={isHeld(r.held) ? undefined : `/review/${r.id}`}
                onOpen={() => router.push(`/review/${r.id}`)}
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
          ))
        )}
      </YStack>
      {reporting ? (
        <ReportFlow subject={reporting} onClose={() => setReporting(null)} onChanged={onChanged} />
      ) : null}
    </YStack>
  );
}
