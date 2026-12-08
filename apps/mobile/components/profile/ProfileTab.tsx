import { imageUrl } from "@screenbuff/catalog";
import { watchedLabel, type DiaryEntry, type TitleCard } from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, Poster, ReviewCard } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { XStack, YStack } from "tamagui";
import { titleLink } from "../../lib/titleLink";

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
              onPress={() => router.push(titleLink(t))}
            />
          ))}
        </XStack>
      )}
    </YStack>
  );
}

/** Five Favorites (movies row, shows row) and recent reviews. Your own profile can edit favorites. */
export function ProfileTab({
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
                onPress={() => router.push(titleLink(r.title))}
              />
              <ReviewCard
                author={author}
                date={watchedLabel(r.watched_on)}
                rating={r.rating}
                text={r.review ?? ""}
                spoiler={r.contains_spoilers}
                imported={r.source === "import"}
                href={`/review/${r.id}`}
                onOpen={() => router.push(`/review/${r.id}`)}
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
