import { Platform } from "react-native";
import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { Badge } from "./Badge";
import { Body } from "./Body";
import { focusRing } from "./focus";
import { HeldNote, type HeldNotes } from "./HeldNote";
import { Icon } from "./Icon";
import { TextLink } from "./TextLink";

export interface IdeaVoteButtonProps {
  /** The idea's title, for the spoken name. */
  title: string;
  votes: number;
  /** Whether the signed-in person voted for it. */
  voted: boolean;
  /** Vote, or take the vote back. (Signed out: send them to sign in.) */
  onVote: () => void;
  /** True while a vote is being saved: presses are ignored. */
  voting?: boolean;
}

/**
 * Phone screen readers skip the group around the button, so there the button says the count too. As a
 * hint, which is read after its name: an accessibility value would become part of the name on Android.
 */
export function spokenVotes(os: string, words: string): { accessibilityHint?: string } {
  return os === "web" ? {} : { accessibilityHint: words };
}

/** The arrow and vote count beside an idea. */
export function IdeaVoteButton({
  title,
  votes,
  voted,
  onVote,
  voting = false,
}: IdeaVoteButtonProps) {
  const count = votes.toLocaleString("en-US");
  const words = `${count} ${votes === 1 ? "vote" : "votes"}`;
  const color = voted ? "$accent" : "$text";
  return (
    // The button's spoken name says what it does, so the group around it says the count.
    <View role="group" aria-label={words} flexShrink={0}>
      <TamaguiButton
        role="button"
        aria-label={voted ? `Remove your vote for ${title}` : `Vote for ${title}`}
        aria-pressed={voted}
        {...spokenVotes(Platform.OS, words)}
        // Tamagui sets aria-disabled from this, and ignores one passed in.
        disabled={voting}
        onPress={voting ? undefined : onVote}
        flexDirection="column"
        alignItems="center"
        justifyContent="center"
        gap={2}
        height={56}
        minWidth={layout.tapMin + 8}
        paddingHorizontal={8}
        borderRadius={radius.md}
        borderWidth={1}
        borderColor={voted ? "$accent" : "$border"}
        backgroundColor={voted ? "$accentSoft" : "transparent"}
        cursor={voting ? "default" : "pointer"}
        {...focusRing}
      >
        <Icon name="chevron-up" size={18} color={color} />
        <Text
          color={color}
          fontFamily={fontFamilies.mono}
          fontSize={fontSize.bodySm}
          lineHeight={textLineHeight(18)}
          fontWeight={fontWeight.medium}
        >
          {count}
        </Text>
      </TamaguiButton>
    </View>
  );
}

/** An idea's status ("Planned"), as a small label. */
export function IdeaStatusTag({ label }: { label: string }) {
  return (
    <View
      flexShrink={0}
      alignSelf="flex-start"
      paddingVertical={3}
      paddingHorizontal={10}
      borderRadius={radius.pill}
      borderWidth={1}
      borderColor="$border"
    >
      <Text
        color="$textSoft"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.caption}
        lineHeight={textLineHeight(16)}
        fontWeight={fontWeight.medium}
      >
        {label}
      </Text>
    </View>
  );
}

export interface IdeaRowProps extends IdeaVoteButtonProps {
  /** Where the title links to (the idea's page). */
  href: string;
  /** Press handler for phones, which have no address bar. */
  onPress?: () => void;
  /** The status in words, e.g. "Planned" (ideaStatusLabel in @screenbuff/db). */
  status: string;
  /** "@username", "Screenbuff" or "A former member" (ideaAuthorLabel in @screenbuff/db). */
  author: string;
  /** Shows the Supporter badge beside the author (ideaHasSupporterBadge in @screenbuff/db). */
  supporter?: boolean;
  /** For your own idea while others can't see it (ideaHeldNotes in @screenbuff/db). */
  notes?: HeldNotes;
}

/** One idea on the board: vote button, title, status and who suggested it. */
export function IdeaRow({
  href,
  onPress,
  status,
  author,
  supporter = false,
  notes,
  ...vote
}: IdeaRowProps) {
  return (
    <XStack alignItems="flex-start" gap={12} paddingVertical={12}>
      <IdeaVoteButton {...vote} />
      <YStack flex={1} minWidth={0} gap={6}>
        <XStack alignItems="flex-start" justifyContent="space-between" gap={12}>
          <TextLink
            href={href}
            onPress={onPress}
            flex={1}
            minWidth={0}
            color="$text"
            textDecorationLine="none"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.body}
            lineHeight={textLineHeight(22)}
            fontWeight={fontWeight.semibold}
          >
            {vote.title}
          </TextLink>
          <IdeaStatusTag label={status} />
        </XStack>
        <XStack alignItems="center" gap={8} flexWrap="wrap">
          <Body color="$textMuted" fontSize={fontSize.bodySm} lineHeight={textLineHeight(18)}>
            {author}
          </Body>
          {supporter ? <Badge kind="supporter" /> : null}
        </XStack>
        <HeldNote notes={notes} />
      </YStack>
    </XStack>
  );
}
