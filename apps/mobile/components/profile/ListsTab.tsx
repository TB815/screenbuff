import { imageUrl } from "@screenbuff/catalog";
import { listPath, listSummaryLabel, type ListSummary } from "@screenbuff/db";
import { Button, EmptyState, ListCard } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { YStack } from "tamagui";

/** A person's lists, most recently changed first. Your own tab has "New list". */
export function ListsTab({
  username,
  isSelf,
  lists,
}: {
  username: string;
  isSelf: boolean;
  lists: ListSummary[];
}) {
  const router = useRouter();
  const newList = isSelf ? (
    <Button label="New list" variant="secondary" onPress={() => router.push("/lists/new")} />
  ) : null;
  if (lists.length === 0) {
    return (
      <EmptyState
        title={isSelf ? "No lists yet." : `@${username} hasn't made any lists yet.`}
        action={newList}
      >
        {isSelf ? "Make one for a theme, a ranking, or a watch party." : null}
      </EmptyState>
    );
  }
  return (
    <YStack gap={12}>
      {lists.map((l) => (
        <ListCard
          key={l.id}
          title={l.name}
          count={l.count}
          by={listSummaryLabel(l)}
          posters={l.posters.map((p) => imageUrl(p, "w185"))}
          onPress={() => router.push(listPath(l.id, l.name))}
        />
      ))}
      {newList}
    </YStack>
  );
}
