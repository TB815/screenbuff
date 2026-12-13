import {
  likeCountLabel,
  likeList,
  listErrorCopy,
  unlikeList,
  type ListDetail,
  type UserRow,
} from "@screenbuff/db";
import { Body, Heading, IconButton, TextLink, textLineHeight } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { Fragment, useEffect, useRef, useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../../lib/supabase";
import { ErrorText } from "../ErrorText";
import { ShareButton } from "../ShareButton";

/** "@dana, @leo", each opening their profile. Goes inside a line of text. */
function People({ people }: { people: UserRow[] }) {
  const router = useRouter();
  return people.map((p, i) => (
    <Fragment key={p.id}>
      {i > 0 ? ", " : null}
      <TextLink
        href={`/u/${p.username}`}
        onPress={() => router.push(`/u/${p.username}`)}
        color="$accent"
      >
        {`@${p.username}`}
      </TextLink>
    </Fragment>
  ));
}

/** The list's name, "by @owner with @friends", description, and its likes (with Like for others). */
export function ListHeader({
  list,
  canLike,
  signedIn,
  onChanged,
  onReport,
}: {
  list: ListDetail;
  /** False for the owner, who can't like their own list. */
  canLike: boolean;
  signedIn: boolean;
  /** Loads the list again, replacing any load from before the like. */
  onChanged: () => void;
  /** Opens the report sheet (signed in, not your own list). */
  onReport?: () => void;
}) {
  const router = useRouter();
  const [liked, setLiked] = useState(list.likedByMe);
  const [count, setCount] = useState(list.likeCount);
  const [error, setError] = useState<string | null>(null);

  // Each load of the list brings the real numbers. One that lands mid-save may be from before it,
  // so it is left for the reload afterwards.
  const saving = useRef(false);
  useEffect(() => {
    if (saving.current) return;
    setLiked(list.likedByMe);
    setCount(list.likeCount);
  }, [list]);

  async function toggleLike() {
    if (!signedIn) return router.push("/sign-in");
    if (saving.current) return;
    const next = !liked;
    // Show it straight away; put it back if saving fails.
    setLiked(next);
    setCount((c) => c + (next ? 1 : -1));
    saving.current = true;
    setError(null);
    try {
      if (next) await likeList(supabase(), list.id);
      else await unlikeList(supabase(), list.id);
    } catch (e) {
      setLiked(!next);
      setCount((c) => c + (next ? -1 : 1));
      setError(listErrorCopy(e));
    } finally {
      saving.current = false;
      onChanged();
    }
  }

  return (
    <YStack gap={10}>
      <Heading fontSize={28} lineHeight={textLineHeight(30)} letterSpacing={-0.5}>
        {list.name}
      </Heading>
      <Body color="$textMuted">
        {"by "}
        <People people={[list.owner]} />
        {list.collaborators.length > 0 ? (
          <>
            {" with "}
            <People people={list.collaborators} />
          </>
        ) : null}
      </Body>
      {list.description ? <Body color="$textSoft">{list.description}</Body> : null}
      <XStack alignItems="center" gap={4} marginLeft={canLike ? -10 : 0}>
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
        <ShareButton card={{ kind: "list", listId: list.id }} path={`/list/${list.id}`} />
      </XStack>
      <ErrorText>{error}</ErrorText>
    </YStack>
  );
}
