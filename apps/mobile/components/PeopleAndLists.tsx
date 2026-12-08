import { listPath, type PeopleListResult } from "@screenbuff/db";
import { Heading, ListCard, UserRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { YStack } from "tamagui";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <YStack gap={12}>
      <Heading fontSize={20}>{title}</Heading>
      <YStack gap={12}>{children}</YStack>
    </YStack>
  );
}

/** Search results from Screenbuff itself: people with accounts, and the lists they've made. */
export function PeopleAndLists({ results }: { results: PeopleListResult[] }) {
  const router = useRouter();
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
              href={`/u/${p.username}`}
              onPress={() => router.push(`/u/${p.username}`)}
            />
          ))}
        </Group>
      ) : null}
      {lists.length > 0 ? (
        <Group title="Lists">
          {lists.map((l) => (
            <ListCard
              key={l.listId}
              title={l.name}
              by={`by @${l.ownerUsername}`}
              count={l.count}
              posters={[]}
              onPress={() => router.push(listPath(l.listId, l.name))}
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}
