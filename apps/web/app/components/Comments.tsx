"use client";

import { track } from "@screenbuff/analytics";
import {
  CommentError,
  deleteComment,
  postComment,
  type CommentRow,
  type CommentTarget,
} from "@screenbuff/db";
import { Body, CommentComposer, CommentList, Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { RelativeTime } from "./RelativeTime";
import { TextLink } from "./TextLink";

function postErrorCopy(error: unknown, target: CommentTarget): string {
  if (error instanceof CommentError) {
    if (error.reason === "too_long") return "Keep comments to 1,000 characters.";
    if (error.reason === "empty") return "Write something first.";
    if (error.reason === "forbidden") {
      return `You can't comment on this ${"logId" in target ? "review" : "list"}.`;
    }
    if (error.reason === "not_a_review") return "This review isn't here anymore.";
  }
  return "We couldn't post your comment. Try again.";
}

/** Comments on a list or review, oldest first, with a box to add one (signed in) and Delete where allowed. */
export function Comments({
  target,
  comments,
  signedIn,
}: {
  target: CommentTarget;
  /** Newest first, as loaded. */
  comments: CommentRow[];
  signedIn: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function post(body: string) {
    setError(null);
    try {
      await postComment(createClient(), target, body);
    } catch (e) {
      setError(postErrorCopy(e, target));
      throw e; // keeps the text in the box
    }
    track("comment_posted");
    router.refresh();
  }

  async function remove(id: number) {
    setError(null);
    try {
      await deleteComment(createClient(), id);
    } catch {
      setError("We couldn't delete that comment. Try again.");
    }
    router.refresh();
  }

  return (
    <section aria-label="Comments">
      <YStack gap={16} maxWidth={640}>
        <Heading render="h2" fontSize={20}>
          Comments
        </Heading>
        {comments.length === 0 ? <Body color="$textMuted">No comments yet.</Body> : null}
        <CommentList
          comments={[...comments].reverse().map((c) => ({
            id: c.id,
            author: c.author.display_name || `@${c.author.username}`,
            body: c.body,
            time: <RelativeTime iso={c.createdAt} />,
            canDelete: c.canDelete,
          }))}
          onDelete={(id) => void remove(id)}
        />
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {signedIn ? (
          <CommentComposer onSubmit={post} />
        ) : (
          <TextLink href="/sign-in">Sign in to comment</TextLink>
        )}
      </YStack>
    </section>
  );
}
