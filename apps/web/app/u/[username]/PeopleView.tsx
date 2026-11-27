"use client";

import {
  FOLLOW_PAGE_SIZE,
  listFollowers,
  listFollowing,
  removeFollower,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, UserRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

/**
 * /u/[username]/followers and /following: a list of people with "Show more" paging. On your own
 * Followers list each row has Remove, which stops that person following you. `initial` is null
 * when the account is private and you can't see it.
 */
export function PeopleView({
  userId,
  username,
  kind,
  initial,
  canRemove,
}: {
  userId: string;
  username: string;
  kind: "followers" | "following";
  initial: Person[] | null;
  canRemove: boolean;
}) {
  const router = useRouter();
  const [people, setPeople] = useState(initial ?? []);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState((initial?.length ?? 0) === FOLLOW_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function showMore() {
    setLoading(true);
    setError(null);
    try {
      const list = kind === "followers" ? listFollowers : listFollowing;
      const next = await list(createClient(), userId, page + 1);
      // A follow made since the first page shifts the pages; skip anyone already shown.
      setPeople((current) => [
        ...current,
        ...next.filter((p) => !current.some((c) => c.id === p.id)),
      ]);
      setPage(page + 1);
      setHasMore(next.length === FOLLOW_PAGE_SIZE);
    } catch {
      setError("We couldn't load more just now. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function remove(name: string) {
    setRemoving(name);
    setError(null);
    try {
      await removeFollower(createClient(), name);
      setPeople((current) => current.filter((p) => p.username !== name));
      // So the profile's follower count is current when you go back to it.
      router.refresh();
    } catch {
      setError(`We couldn't remove @${name} just now. Try again.`);
    } finally {
      setRemoving(null);
    }
  }

  let body;
  if (initial === null) {
    body = <EmptyState title="This account is private." />;
  } else if (people.length === 0) {
    body = (
      <EmptyState title={kind === "followers" ? "No followers yet" : "Not following anyone yet"} />
    );
  } else {
    body = (
      <YStack gap={16}>
        <YStack>
          {people.map((p) => {
            const name = p.username ?? "";
            return (
              <UserRow
                key={p.id}
                username={name}
                displayName={p.display_name}
                avatarUrl={p.avatar_url}
                href={`/u/${encodeURIComponent(name)}`}
                trailing={
                  canRemove ? (
                    <Button
                      label="Remove"
                      accessibilityLabel={`Remove @${name}`}
                      variant="secondary"
                      loading={removing === name}
                      onPress={() => void remove(name)}
                    />
                  ) : undefined
                }
              />
            );
          })}
        </YStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {hasMore ? (
          <YStack alignSelf="flex-start">
            <Button
              label="Show more"
              variant="secondary"
              loading={loading}
              onPress={() => void showMore()}
            />
          </YStack>
        ) : null}
      </YStack>
    );
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <YStack gap={6}>
          <TextLink href={`/u/${encodeURIComponent(username)}`} color="$textMuted">
            {`@${username}`}
          </TextLink>
          <Heading render="h1" fontSize={32}>
            {kind === "followers" ? "Followers" : "Following"}
          </Heading>
        </YStack>
        {body}
      </YStack>
    </Content>
  );
}
