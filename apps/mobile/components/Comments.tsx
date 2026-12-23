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
import { ReportFlow, useMutedWords, type ReportSubject } from "./safety";

const idOf = (c: CommentRow) => c.id;

/** Comments on a list or review, oldest first, with a box to add one (signed in) and Delete where allowed. */
export function Comments({
  target,
  comments,
  signedIn,
  canPost = true,
  viewerId = null,
  ownerName,
  onChanged,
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
  /** Something was posted or deleted: load them again. */
  onChanged: () => void;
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
      setError(commentErrorCopy(e, target, ownerName));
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

  async function setHidden(id: number, hidden: boolean) {
    setError(null);
    try {
      await hideComment(supabase(), id, hidden);
    } catch {
      setError("We couldn't do that. Try again.");
      return;
    }
    if (hidden) track("comment_hidden");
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
          supporter: c.author.supporter,
          body: c.body,
          time: timeAgo(c.createdAt),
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
        onUserPress={(name) => router.push(`/u/${name.toLowerCase()}`)}
      />
      <ErrorText>{error}</ErrorText>
      {reporting ? (
        <ReportFlow subject={reporting} onClose={() => setReporting(null)} onChanged={onChanged} />
      ) : null}
      {!canPost ? null : signedIn ? (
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
