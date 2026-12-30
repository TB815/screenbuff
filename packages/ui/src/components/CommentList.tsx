import type { ReactNode } from "react";
import { Button as TamaguiButton, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";
import { Badge } from "./Badge";
import { focusRing } from "./focus";
import { HeldNote, type HeldNotes } from "./HeldNote";
import { MutedCollapse } from "./MutedCollapse";
import { TextLink } from "./TextLink";

export interface CommentListItem {
  id: number;
  /** The author's display name, or their @username if they have none. */
  author: string;
  /** The author's username, without the @. Links to their profile, and shows next to a display name. */
  username?: string | null;
  /** Shows the Supporter badge beside the author. */
  supporter?: boolean;
  body: string;
  /** e.g. "2h". */
  time: ReactNode;
  /** True for your own comments and for comments on your own things. */
  canDelete: boolean;
  /** The muted word that matched this comment, if any: the text is hidden behind "Show". */
  mutedPhrase?: string | null;
  /** On your own thing, a comment you hid: shown dimmed, with Unhide. */
  hidden?: boolean;
  /** Removed by Screenbuff (only its author sees it): the body is replaced by a notice. */
  removed?: boolean;
  /** For your own comment while others can't see it (heldNotes in @screenbuff/db). */
  notes?: HeldNotes;
  /** The "⋯" menu items (Report, Hide comment). No menu when empty or left out. */
  menu?: ActionMenuItem[];
}

export interface CommentListProps {
  comments: CommentListItem[];
  onDelete(id: number): void;
  /** Shown as "Unhide" on hidden comments. */
  onUnhide?(id: number): void;
  /** What pressing an author or an @mention does (phones have no address bar). */
  onUserPress?(name: string): void;
}

// An @name that is not glued to the end of a word (so a@b.com is not a mention).
const MENTION = /(^|[^a-z0-9_])@([a-z0-9_]{3,20})(?![a-z0-9_])/gi;

/** Splits text into plain runs and @mentions. */
export function splitMentions(text: string): { text: string; mention?: string }[] {
  const parts: { text: string; mention?: string }[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION)) {
    const start = (m.index ?? 0) + (m[1] ?? "").length;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: `@${m[2]}`, mention: m[2] as string });
    last = start + 1 + (m[2] as string).length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

const userHref = (name: string) => `/u/${name.toLowerCase()}`;

/** Who wrote it, as a link to their profile that is tall enough to tap. */
function Author({
  author,
  username,
  onUserPress,
}: {
  author: string;
  username?: string | null;
  onUserPress?: (name: string) => void;
}) {
  const handle = username ? `@${username}` : null;
  const showHandle = handle !== null && handle !== author;
  const names = (
    <>
      <Text
        color="$text"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.body}
        lineHeight={textLineHeight(20)}
        fontWeight={fontWeight.semibold}
        numberOfLines={1}
        flexShrink={1}
      >
        {author}
      </Text>
      {showHandle ? (
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          numberOfLines={1}
          flexShrink={1}
        >
          {handle}
        </Text>
      ) : null}
    </>
  );
  const frame = { alignItems: "center", gap: 6, flexShrink: 1, minWidth: 0 } as const;
  if (!username) return <XStack {...frame}>{names}</XStack>;
  return (
    <XStack
      // render="a" makes a real link on the web; native ignores both props.
      {...({ href: userHref(username), render: "a" } as object)}
      role="link"
      aria-label={showHandle ? `${author}, ${handle}` : author}
      onPress={onUserPress ? () => onUserPress(username) : undefined}
      minHeight={layout.tapMin}
      cursor="pointer"
      {...frame}
      {...focusRing}
    >
      {names}
    </XStack>
  );
}

/** The comments under a list or review, oldest first, with @mentions as links and a Delete where allowed. */
export function CommentList({ comments, onDelete, onUnhide, onUserPress }: CommentListProps) {
  return (
    <YStack gap={4}>
      {comments.map((c) => (
        <YStack
          key={c.id}
          role="article"
          gap={4}
          paddingVertical={10}
          borderBottomWidth={1}
          borderBottomColor="$border"
        >
          <YStack gap={4} opacity={c.hidden ? 0.55 : 1}>
            <XStack alignItems="center" flexWrap="wrap" columnGap={8}>
              <Author author={c.author} username={c.username} onUserPress={onUserPress} />
              {c.supporter ? (
                // The badge sits at the top of its box, so this centers it on the name.
                <XStack>
                  <Badge kind="supporter" />
                </XStack>
              ) : null}
              <Text
                color="$textMuted"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.caption}
                lineHeight={textLineHeight(16)}
              >
                {c.time}
              </Text>
            </XStack>
            {c.removed ? (
              <Text
                color="$textMuted"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.body}
                lineHeight={textLineHeight(22)}
                fontStyle="italic"
              >
                Removed by Screenbuff
              </Text>
            ) : (
              <MutedCollapse phrase={c.mutedPhrase ?? null}>
                <Text
                  color="$textSoft"
                  fontFamily={fontFamilies.ui}
                  fontSize={fontSize.body}
                  lineHeight={textLineHeight(22)}
                >
                  {splitMentions(c.body).map((p, i) =>
                    p.mention ? (
                      <TextLink
                        key={i}
                        href={userHref(p.mention)}
                        onPress={onUserPress ? () => onUserPress(p.mention as string) : undefined}
                        color="$accent"
                        fontWeight={fontWeight.semibold}
                      >
                        {p.text}
                      </TextLink>
                    ) : (
                      p.text
                    ),
                  )}
                </Text>
              </MutedCollapse>
            )}
            <HeldNote notes={c.notes} />
          </YStack>
          {c.menu && c.menu.length > 0 ? (
            <XStack alignSelf="flex-start" marginLeft={-10}>
              <ActionMenu label={`More actions for comment by ${c.author}`} items={c.menu} />
            </XStack>
          ) : null}
          {c.hidden && onUnhide ? (
            <TamaguiButton
              role="button"
              aria-label={`Unhide comment by ${c.author}`}
              onPress={() => onUnhide(c.id)}
              alignSelf="flex-start"
              minHeight={layout.tapMin}
              height="auto"
              paddingHorizontal={0}
              borderWidth={0}
              borderRadius={radius.sm}
              backgroundColor="transparent"
              cursor="pointer"
              {...focusRing}
            >
              <Text
                color="$accent"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.bodySm}
                lineHeight={textLineHeight(18)}
                fontWeight={fontWeight.semibold}
              >
                Unhide
              </Text>
            </TamaguiButton>
          ) : null}
          {c.canDelete ? (
            <TamaguiButton
              role="button"
              aria-label={`Delete comment by ${c.author}`}
              onPress={() => onDelete(c.id)}
              alignSelf="flex-start"
              minHeight={layout.tapMin}
              height="auto"
              paddingHorizontal={0}
              borderWidth={0}
              borderRadius={radius.sm}
              backgroundColor="transparent"
              cursor="pointer"
              {...focusRing}
            >
              <Text
                color="$textMuted"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.bodySm}
                lineHeight={textLineHeight(18)}
                fontWeight={fontWeight.semibold}
              >
                Delete
              </Text>
            </TamaguiButton>
          ) : null}
        </YStack>
      ))}
    </YStack>
  );
}
