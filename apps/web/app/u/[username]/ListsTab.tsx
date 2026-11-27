"use client";

import { imageUrl } from "@screenbuff/catalog";
import type { ListSummary } from "@screenbuff/db";
import { EmptyState, ListCard } from "@screenbuff/ui";
import { XStack, YStack } from "tamagui";
import { Grid } from "../../components/Content";
import { BlockLink, TextLink } from "../../components/TextLink";
import { listPath } from "../../../lib/listPath";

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
  const newList = isSelf ? (
    <XStack>
      <TextLink href="/lists/new">New list</TextLink>
    </XStack>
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
    <YStack gap={16}>
      {newList}
      <Grid>
        {lists.map((l) => (
          <BlockLink key={l.id} href={listPath(l.id, l.name)} label={l.name}>
            <ListCard
              title={l.name}
              count={l.count}
              by={
                [l.isRanked ? "Ranked" : null, l.isCollaborative ? "With friends" : null]
                  .filter(Boolean)
                  .join(" · ") || undefined
              }
              posters={l.posters.map((p) => imageUrl(p, "w185"))}
            />
          </BlockLink>
        ))}
      </Grid>
    </YStack>
  );
}
