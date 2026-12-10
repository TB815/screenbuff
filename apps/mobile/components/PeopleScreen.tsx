import {
  FOLLOW_PAGE_SIZE,
  getProfileAccess,
  listFollowers,
  listFollowing,
  removeFollower,
  type Loaded,
  type UserRow as Person,
} from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, UserRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { YStack } from "tamagui";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { useLoaded } from "../lib/useLoaded";
import { ErrorText } from "./ErrorText";
import { Loading, NotFound, Unavailable } from "./LoadStates";
import { Scroller } from "./Scroller";
import { TopBar } from "./TopBar";

type Kind = "followers" | "following";

interface PeopleData {
  userId: string;
  /** The first page, or null when the account is private and you can't see it. */
  people: Person[] | null;
  canRemove: boolean;
}

const listFor = (kind: Kind) => (kind === "followers" ? listFollowers : listFollowing);

async function loadPeople(
  username: string,
  kind: Kind,
  viewerId: string | null,
): Promise<Loaded<PeopleData>> {
  const client = supabase();
  const access = await getProfileAccess(client, username, viewerId);
  if (!access) return { status: "not_found" };
  return {
    status: "ok",
    data: {
      userId: access.profile.id,
      people: access.canSee ? await listFor(kind)(client, access.profile.id, 0) : null,
      canRemove: kind === "followers" && access.followState === "self",
    },
  };
}

/** /u/{username}/followers and /following. */
export function PeopleScreen({ username, kind }: { username: string; kind: Kind }) {
  const { state } = useAuth();
  const viewerId = state.status === "ready" ? state.userId : null;
  const { loaded, retry } = useLoaded(
    useCallback(() => loadPeople(username, kind, viewerId), [username, kind, viewerId]),
  );
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <YStack gap={4}>
        <Body color="$textMuted">{`@${username}`}</Body>
        <Heading fontSize={28}>{kind === "followers" ? "Followers" : "Following"}</Heading>
      </YStack>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" && loaded.data.people === null ? (
        <EmptyState title="This account is private." />
      ) : null}
      {loaded?.status === "ok" && loaded.data.people !== null ? (
        <PeopleList
          userId={loaded.data.userId}
          kind={kind}
          initial={loaded.data.people}
          canRemove={loaded.data.canRemove}
        />
      ) : null}
    </Scroller>
  );
}

/** People with "Show more" paging. On your own Followers each row has Remove. */
function PeopleList({
  userId,
  kind,
  initial,
  canRemove,
}: {
  userId: string;
  kind: Kind;
  initial: Person[];
  canRemove: boolean;
}) {
  const router = useRouter();
  const [people, setPeople] = useState(initial);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(initial.length === FOLLOW_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A fresh first page (the screen came back into view) starts the list over.
  useEffect(() => {
    setPeople(initial);
    setPage(0);
    setHasMore(initial.length === FOLLOW_PAGE_SIZE);
  }, [initial]);

  async function showMore() {
    setLoading(true);
    setError(null);
    try {
      const next = await listFor(kind)(supabase(), userId, page + 1);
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
      await removeFollower(supabase(), name);
      setPeople((current) => current.filter((p) => p.username !== name));
    } catch {
      setError(`We couldn't remove @${name} just now. Try again.`);
    } finally {
      setRemoving(null);
    }
  }

  if (people.length === 0) {
    return (
      <EmptyState title={kind === "followers" ? "No followers yet" : "Not following anyone yet"} />
    );
  }
  return (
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
              href={`/u/${name}`}
              onPress={() => router.push(`/u/${name}`)}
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
      <ErrorText>{error}</ErrorText>
      {hasMore ? (
        <Button
          label="Show more"
          variant="secondary"
          loading={loading}
          onPress={() => void showMore()}
        />
      ) : null}
    </YStack>
  );
}
