import { useWindowDimensions } from "react-native";
import { Text, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";
import { Poster } from "./Poster";

export interface PickCardProps {
  title: string;
  year: number | null;
  kind: "film" | "tv";
  imageUrl?: string | null;
  /** Why it was picked, e.g. "Because you loved Heat". Clamped to two lines. */
  reason: string;
  /** Where to watch, e.g. "On Netflix" or "Not streaming". */
  watchLabel: string;
  onPress: () => void;
  onNotInterested: () => void;
  onAlreadySeen: () => void;
  busy?: boolean;
}

/**
 * The card's width: 140 at normal text size, growing with the phone's text size setting up to 200
 * (every card in a row the same width). Past that the button labels wrap onto a second line.
 */
export function pickCardWidth(fontScale: number): number {
  return Math.min(200, Math.round(140 * Math.max(1, fontScale)));
}

/** One recommended title: poster, why, where to watch, and two quiet ways to dismiss it. */
export function PickCard({
  title,
  year,
  kind,
  imageUrl,
  reason,
  watchLabel,
  onPress,
  onNotInterested,
  onAlreadySeen,
  busy = false,
}: PickCardProps) {
  const { fontScale } = useWindowDimensions();
  return (
    <YStack width={pickCardWidth(fontScale)} gap={6} role="group" aria-label={title}>
      <Poster title={title} kind={kind} imageUrl={imageUrl} size="md" onPress={onPress} />
      <Text
        color="$text"
        fontFamily={fontFamilies.ui}
        fontWeight={fontWeight.semibold}
        fontSize={fontSize.body}
        lineHeight={textLineHeight(20)}
      >
        {title}
      </Text>
      {year != null ? (
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.caption}
          lineHeight={textLineHeight(16)}
        >
          {String(year)}
        </Text>
      ) : null}
      <Body numberOfLines={2} fontSize={fontSize.caption} lineHeight={textLineHeight(16)}>
        {reason}
      </Body>
      <Body color="$textMuted" fontSize={fontSize.caption} lineHeight={textLineHeight(16)}>
        {watchLabel}
      </Body>
      <Button
        variant="secondary"
        label="Not interested"
        accessibilityLabel={`Not interested in ${title}`}
        disabled={busy}
        onPress={onNotInterested}
      />
      <Button
        variant="secondary"
        label="Already seen"
        accessibilityLabel={`Already seen ${title}`}
        disabled={busy}
        onPress={onAlreadySeen}
      />
    </YStack>
  );
}
