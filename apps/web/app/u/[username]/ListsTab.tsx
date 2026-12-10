"use client";

import { imageUrl } from "@screenbuff/catalog";
import {
  listPath,
  listSummaryLabel,
  sharedListLabel,
  type ListSummary,
  type SharedList,
} from "@screenbuff/db";
import { EmptyState, Heading, ListCard } from "@screenbuff/ui";
import { XStack, YStack } from "tamagui";
import { Grid } from "../../components/Content";
import { BlockLink, TextLink } from "../../components/TextLink";

/** Lists as cards that link to them, each with a line of `by` text. */
function Cards<T extends ListSummary>({
  lists,
  by,
  label,
}: {
  lists: T[];
  by: (list: T) => string | undefined;
  /** The link's spoken name. */
  label: (list: T) => string;
}) {
  return (
    <Grid>
      {lists.map((l) => (
        <BlockLink key={l.id} href={listPath(l.id, l.name)} label={label(l)}>
          <ListCard
            title={l.name}
            count={l.count}
            by={by(l)}
            posters={l.posters.map((p) => imageUrl(p, "w185"))}
          />
        </BlockLink>
      ))}
    </Grid>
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
  const newList = isSelf ? (
    <XStack>
      <TextLink href="/lists/new">New list</TextLink>
    </XStack>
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
      <YStack gap={16}>
        {newList}
        <Cards lists={lists} by={listSummaryLabel} label={(l) => l.name} />
      </YStack>
    );
  if (sharedLists.length === 0) return own;
  return (
    <YStack gap={32}>
      {own}
      <section aria-label="Lists with friends">
        <YStack gap={16}>
          <Heading render="h2" fontSize={20}>
            Lists with friends
          </Heading>
          <Cards
            lists={sharedLists}
            by={sharedListLabel}
            label={(l) => `${l.name}, ${sharedListLabel(l)}`}
          />
        </YStack>
      </section>
    </YStack>
  );
}
