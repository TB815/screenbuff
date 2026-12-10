import { imageUrl } from "@screenbuff/catalog";
import {
  listPath,
  listSummaryLabel,
  sharedListLabel,
  type ListSummary,
  type SharedList,
} from "@screenbuff/db";
import { Button, EmptyState, Heading, ListCard, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { YStack } from "tamagui";

function Card({ list, by }: { list: ListSummary; by: string | undefined }) {
  const router = useRouter();
  return (
    <ListCard
      title={list.name}
      count={list.count}
      by={by}
      posters={list.posters.map((p) => imageUrl(p, "w185"))}
      onPress={() => router.push(listPath(list.id, list.name))}
    />
  );
}

/**
 * A person's lists, most recently changed first. Your own tab has "New list", and the friends'
 * lists you're on.
 */
export function ListsTab({
  username,
  isSelf,
  lists,
  sharedLists,
}: {
  username: string;
  isSelf: boolean;
  lists: ListSummary[];
  /** Empty except on your own profile. */
  sharedLists: SharedList[];
}) {
  const router = useRouter();
  const newList = isSelf ? (
    <Button label="New list" variant="secondary" onPress={() => router.push("/lists/new")} />
  ) : null;
  const own =
    lists.length === 0 ? (
      <EmptyState
        title={isSelf ? "No lists yet." : `@${username} hasn't made any lists yet.`}
        action={newList}
      >
        {isSelf ? "Make one for a theme, a ranking, or a watch party." : null}
      </EmptyState>
    ) : (
      <YStack gap={12}>
        {lists.map((l) => (
          <Card key={l.id} list={l} by={listSummaryLabel(l)} />
        ))}
        {newList}
      </YStack>
    );
  if (sharedLists.length === 0) return own;
  return (
    <YStack gap={24}>
      {own}
      <YStack role="region" aria-label="Lists with friends" gap={12}>
        <Heading fontSize={20} lineHeight={textLineHeight(24)}>
          Lists with friends
        </Heading>
        {sharedLists.map((l) => (
          <Card key={l.id} list={l} by={sharedListLabel(l)} />
        ))}
      </YStack>
    </YStack>
  );
}
