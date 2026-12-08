import { track } from "@screenbuff/analytics";
import {
  commentErrorCopy,
  deleteComment,
  postComment,
  timeAgo,
  type CommentRow,
  type CommentTarget,
} from "@screenbuff/db";
import { Body, Button, CommentComposer, CommentList, Heading } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { YStack } from "tamagui";
import { supabase } from "../lib/supabase";
import { ErrorText } from "./ErrorText";

/** Comments on a list or review, oldest first, with a box to add one (signed in) and Delete where allowed. */
export function Comments({
  target,
  comments,
  signedIn,
  onChanged,
}: {
  target: CommentTarget;
  /** Newest first, as loaded. */
  comments: CommentRow[];
  signedIn: boolean;
  /** Something was posted or deleted: load them again. */
  onChanged: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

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
    } catch {
      setError("We couldn't delete that comment. Try again.");
    }
    onChanged();
  }

  return (
    <YStack role="region" aria-label="Comments" gap={16}>
      <Heading fontSize={20}>Comments</Heading>
      {comments.length === 0 ? <Body color="$textMuted">No comments yet.</Body> : null}
      <CommentList
        comments={[...comments].reverse().map((c) => ({
          id: c.id,
          author: c.author.display_name || `@${c.author.username}`,
          body: c.body,
          time: timeAgo(c.createdAt),
          canDelete: c.canDelete,
        }))}
        onDelete={(id) => void remove(id)}
        onMentionPress={(name) => router.push(`/u/${name.toLowerCase()}`)}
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
