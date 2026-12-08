import type { PeopleListResult } from "@screenbuff/db";
import { Heading, ListCard, UserRow } from "@screenbuff/ui";
import type { ReactNode } from "react";
import { YStack } from "tamagui";
import { listPath } from "../../lib/listPath";
import { Grid } from "../components/Content";
import { BlockLink } from "../components/TextLink";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <YStack gap={16}>
        <Heading render="h2">{title}</Heading>
        <Grid min={280}>{children}</Grid>
      </YStack>
    </section>
  );
}

/** Search results from Screenbuff itself: people with accounts, and the lists they've made. */
export function PeopleAndLists({ results }: { results: PeopleListResult[] }) {
  const people = results.filter((r) => r.kind === "person");
  const lists = results.filter((r) => r.kind === "list");
  return (
    <>
      {people.length > 0 ? (
        <Group title="People">
          {people.map((p) => (
            <UserRow
              key={p.userId}
              username={p.username}
              displayName={p.displayName}
              avatarUrl={p.avatarUrl}
              href={`/u/${encodeURIComponent(p.username)}`}
            />
          ))}
        </Group>
      ) : null}
      {lists.length > 0 ? (
        <Group title="Lists">
          {lists.map((l) => (
            <BlockLink
              key={l.listId}
              href={listPath(l.listId, l.name)}
              label={`${l.name}, by @${l.ownerUsername}`}
            >
              <ListCard title={l.name} by={`by @${l.ownerUsername}`} count={l.count} posters={[]} />
            </BlockLink>
          ))}
        </Group>
      ) : null}
    </>
  );
}
