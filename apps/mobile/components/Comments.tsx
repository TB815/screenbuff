import { track } from "@screenbuff/analytics";
import {
  commentErrorCopy,
  COMMENTS_PAGE_SIZE,
  deleteComment,
  firstPage,
  getComments,
  nextPage,
  postComment,
  refreshFirstPage,
  timeAgo,
  type CommentRow,
  type CommentTarget,
} from "@screenbuff/db";
import { Body, Button, CommentComposer, CommentList, Heading } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { ErrorText } from "./ErrorText";

const idOf = (c: CommentRow) => c.id;

/** Comments on a list or review, oldest first, with a box to add one (signed in) and Delete where allowed. */
export function Comments({
  target,
  comments,
  signedIn,
  onChanged,
}: {
  target: CommentTarget;
  /** The newest page, newest first. */
  comments: CommentRow[];
  signedIn: boolean;
  /** Something was posted or deleted: load them again. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState(() => firstPage(comments, COMMENTS_PAGE_SIZE));
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  // A fresh newest page (after posting or deleting) joins the earlier ones already loaded.
  useEffect(() => {
    setList((current) => refreshFirstPage(current, comments, COMMENTS_PAGE_SIZE, idOf));
  }, [comments]);

  async function showEarlier() {
    const last = list.last;
    if (!last || loading) return;
    setLoading(true);
    setLoadFailed(false);
    try {
      const page = await getComments(supabase(), target, {
        before: { at: last.createdAt, id: last.id },
        limit: COMMENTS_PAGE_SIZE,
      });
      setList((current) => nextPage(current, last, page, COMMENTS_PAGE_SIZE, idOf));
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function post(body: string) {
    setError(null);
    try {
      await postComment(supabase(), target, body);
    } catch (e) {
      setError(commentErrorCopy(e, target));
      throw e; // keeps the text in the box
    }
    track("comment_posted");
    onChanged();
  }

  async function remove(id: number) {
    setError(null);
    try {
      await deleteComment(supabase(), id);
      setList((current) => ({ ...current, items: current.items.filter((c) => c.id !== id) }));
    } catch {
      setError("We couldn't delete that comment. Try again.");
    }
    onChanged();
  }

  return (
    <YStack role="region" aria-label="Comments" gap={16}>
      <Heading fontSize={20}>Comments</Heading>
      {list.items.length === 0 && !list.hasMore ? (
        <Body color="$textMuted">No comments yet.</Body>
      ) : null}
      {list.hasMore ? (
        <Button
          label="Show earlier comments"
          variant="secondary"
          loading={loading}
          onPress={() => void showEarlier()}
        />
      ) : null}
      <ErrorText>{loadFailed ? "We couldn't load earlier comments. Try again." : null}</ErrorText>
      <CommentList
        comments={[...list.items].reverse().map((c) => ({
          id: c.id,
          author: c.author.display_name || `@${c.author.username}`,
          username: c.author.username,
          body: c.body,
          time: timeAgo(c.createdAt),
          canDelete: c.canDelete,
        }))}
        onDelete={(id) => void remove(id)}
        onUserPress={(name) => router.push(`/u/${name.toLowerCase()}`)}
      />
      <ErrorText>{error}</ErrorText>
      {signedIn ? (
        <CommentComposer onSubmit={post} />
      ) : (
        <Button
          label="Sign in to comment"
          variant="ghost"
          onPress={() => router.push("/sign-in")}
        />
      )}
    </YStack>
  );
}
