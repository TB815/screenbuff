"use client";

import { likeCountLabel, likeList, listErrorCopy, unlikeList, type UserRow } from "@screenbuff/db";
import { Body, Heading, IconButton } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { ShareButton } from "../../components/ShareButton";
import { TextLink } from "../../components/TextLink";

const profileHref = (username: string) => `/u/${encodeURIComponent(username)}`;

function People({ people }: { people: UserRow[] }) {
  return (
    <>
      {people.map((p, i) => (
        <Fragment key={p.id}>
          {i > 0 ? <Body color="$textMuted">, </Body> : null}
          <TextLink href={profileHref(p.username ?? "")}>{`@${p.username}`}</TextLink>
        </Fragment>
      ))}
    </>
  );
}

/** The list's name, "by @owner with @friends", description, and its likes (with Like for others). */
export function ListHeader({
  listId,
  name,
  description,
  owner,
  collaborators,
  likeCount,
  likedByMe,
  canLike,
  signedIn,
  onReport,
}: {
  listId: number;
  name: string;
  description: string | null;
  owner: UserRow;
  collaborators: UserRow[];
  likeCount: number;
  likedByMe: boolean;
  /** False for the owner, who can't like their own list. */
  canLike: boolean;
  signedIn: boolean;
  /** Opens the report sheet (signed in, not your own list). */
  onReport?: () => void;
}) {
  const router = useRouter();
  const [liked, setLiked] = useState(likedByMe);
  const [count, setCount] = useState(likeCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLiked(likedByMe);
    setCount(likeCount);
  }, [likedByMe, likeCount]);

  async function toggleLike() {
    if (!signedIn) return router.push("/sign-in");
    if (busy) return;
    const next = !liked;
    // Show it straight away; put it back if saving fails.
    setLiked(next);
    setCount((c) => c + (next ? 1 : -1));
    setBusy(true);
    setError(null);
    try {
      if (next) await likeList(createClient(), listId);
      else await unlikeList(createClient(), listId);
    } catch (e) {
      setLiked(!next);
      setCount((c) => c + (next ? -1 : 1));
      setError(listErrorCopy(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <YStack gap={12}>
      <Heading render="h1" fontSize={44} letterSpacing={-1}>
        {name}
      </Heading>
      <XStack flexWrap="wrap" alignItems="baseline" gap={4}>
        <Body color="$textMuted">by </Body>
        <People people={[owner]} />
        {collaborators.length > 0 ? (
          <>
            <Body color="$textMuted"> with </Body>
            <People people={collaborators} />
          </>
        ) : null}
      </XStack>
      {description ? (
        <Body color="$textSoft" maxWidth={640}>
          {description}
        </Body>
      ) : null}
      <XStack alignItems="center" gap={4}>
        {canLike ? (
          <IconButton
            icon="heart"
            label="Like this list"
            active={liked}
            onPress={() => void toggleLike()}
          />
        ) : null}
        <Body color="$textMuted">{likeCountLabel(count)}</Body>
        {onReport ? <IconButton icon="flag" label="Report" onPress={onReport} /> : null}
      </XStack>
      <XStack>
        <ShareButton card={{ kind: "list", listId }} path={`/list/${listId}`} />
      </XStack>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
    </YStack>
  );
}
