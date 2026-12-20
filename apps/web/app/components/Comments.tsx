"use client";

import { track } from "@screenbuff/analytics";
import {
  commentErrorCopy,
  COMMENTS_PAGE_SIZE,
  deleteComment,
  firstPage,
  getComments,
  heldNotes,
  hideComment,
  mutedMatch,
  nextPage,
  postComment,
  refreshFirstPage,
  type CommentRow,
  type CommentTarget,
} from "@screenbuff/db";
import { Body, Button, CommentComposer, CommentList, Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { RelativeTime } from "./RelativeTime";
import { ReportFlow, useMutedWords, type ReportSubject } from "./safety";
import { TextLink } from "./TextLink";

const idOf = (c: CommentRow) => c.id;

/** Comments on a list or review, oldest first, with a box to add one (signed in) and Delete where allowed. */
export function Comments({
  target,
  comments,
  signedIn,
  canPost = true,
  viewerId = null,
  ownerName,
}: {
  target: CommentTarget;
  /** The newest page, newest first. */
  comments: CommentRow[];
  signedIn: boolean;
  /** False while a review is being checked: the database takes no comments on it yet. */
  canPost?: boolean;
  /** The signed-in person (their own comments have no Report). */
  viewerId?: string | null;
  /** Whose review or list this is, for the "who can comment" message. */
  ownerName?: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState(() => firstPage(comments, COMMENTS_PAGE_SIZE));
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const mutedWords = useMutedWords(signedIn);
  const [reporting, setReporting] = useState<ReportSubject | null>(null);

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
      const page = await getComments(createClient(), target, {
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
      await postComment(createClient(), target, body);
    } catch (e) {
      setError(commentErrorCopy(e, target, ownerName));
      throw e; // keeps the text in the box
    }
    track("comment_posted");
    router.refresh();
  }

  async function remove(id: number) {
    setError(null);
    try {
      await deleteComment(createClient(), id);
      setList((current) => ({ ...current, items: current.items.filter((c) => c.id !== id) }));
    } catch {
      setError("We couldn't delete that comment. Try again.");
    }
    router.refresh();
  }

  async function setHidden(id: number, hidden: boolean) {
    setError(null);
    try {
      await hideComment(createClient(), id, hidden);
    } catch {
      setError("We couldn't do that. Try again.");
      return;
    }
    if (hidden) track("comment_hidden");
    router.refresh();
  }

  return (
    <section aria-label="Comments">
      <YStack gap={16} maxWidth={640}>
        <Heading render="h2" fontSize={20}>
          Comments
        </Heading>
        {list.items.length === 0 && !list.hasMore ? (
          <Body color="$textMuted">No comments yet.</Body>
        ) : null}
        {list.hasMore ? (
          <YStack alignSelf="flex-start">
            <Button
              label="Show earlier comments"
              variant="secondary"
              loading={loading}
              onPress={() => void showEarlier()}
            />
          </YStack>
        ) : null}
        {loadFailed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load earlier comments. Try again.
          </Body>
        ) : null}
        <CommentList
          comments={[...list.items].reverse().map((c) => ({
            id: c.id,
            author: c.author.display_name || `@${c.author.username}`,
            username: c.author.username,
            supporter: c.author.supporter,
            body: c.body,
            time: <RelativeTime iso={c.createdAt} />,
            canDelete: c.canDelete,
            mutedPhrase: mutedMatch(c.body, mutedWords),
            hidden: c.hidden,
            removed: c.removed,
            notes: heldNotes(c.held),
            menu: [
              ...(signedIn && !c.removed && c.author.id !== viewerId
                ? [
                    {
                      id: "report",
                      label: "Report",
                      icon: "flag" as const,
                      onPress: () =>
                        setReporting({
                          target: { kind: "comment", id: c.id },
                          authorName: c.author.display_name || `@${c.author.username}`,
                          authorUsername: c.author.username,
                        }),
                    },
                  ]
                : []),
              ...(c.canHide && !c.hidden && !c.removed
                ? [
                    {
                      id: "hide",
                      label: "Hide comment",
                      icon: "eye-off" as const,
                      onPress: () => void setHidden(c.id, true),
                    },
                  ]
                : []),
            ],
          }))}
          onDelete={(id) => void remove(id)}
          onUnhide={(id) => void setHidden(id, false)}
        />
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {reporting ? <ReportFlow subject={reporting} onClose={() => setReporting(null)} /> : null}
        {!canPost ? null : signedIn ? (
          <CommentComposer onSubmit={post} />
        ) : (
          <TextLink href="/sign-in">Sign in to comment</TextLink>
        )}
      </YStack>
    </section>
  );
}
