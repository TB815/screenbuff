import { Image } from "react-native";
import { Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, radius } from "../tokens";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { Sheet } from "./Sheet";

export type ShareShape = "story" | "square";

export interface ShareSheetProps {
  /** The card image for the current shape. Empty while the phone is still fetching it. */
  previewUrl: string;
  shape: ShareShape;
  onShapeChange: (shape: ShareShape) => void;
  onShare: () => void;
  /** Web only: saves the image. The button is left out without it. */
  onDownload?: () => void;
  /** Copies the card's link. The button is left out without it. */
  onCopyLink?: () => void;
  /** Making or sending the card; every control is off until it is done. */
  busy: boolean;
  /** Keep Copy link usable while `busy` (the link never needs the picture). Off by default. */
  copyLinkAlwaysOn?: boolean;
  /** How sharing went, shown under the buttons. */
  message?: string;
  /** The message is a problem rather than a confirmation. */
  error?: boolean;
  open?: boolean;
  onClose?: () => void;
}

const SIZES = { story: { w: 180, h: 320 }, square: { w: 260, h: 260 } } as const;

/** Preview a card, pick Story or Square, then share it, save it or copy its link. */
export function ShareSheet({
  previewUrl,
  shape,
  onShapeChange,
  onShare,
  onDownload,
  onCopyLink,
  busy,
  copyLinkAlwaysOn = false,
  message,
  error = false,
  open = true,
  onClose = () => {},
}: ShareSheetProps) {
  const { w, h } = SIZES[shape];
  const pick = (s: ShareShape) => () => {
    if (!busy) onShapeChange(s);
  };
  return (
    <Sheet open={open} title="Share card" onClose={onClose}>
      <YStack gap={14} paddingTop={8} alignItems="stretch">
        <View alignSelf="center" role="img" aria-label="Card preview" opacity={busy ? 0.6 : 1}>
          <View
            width={w}
            height={h}
            overflow="hidden"
            borderRadius={radius.md}
            backgroundColor="$surface3"
          >
            {previewUrl ? (
              <Image
                source={{ uri: previewUrl }}
                accessible={false}
                style={{ width: w, height: h }}
                resizeMode="cover"
              />
            ) : null}
          </View>
        </View>
        <XStack role="group" aria-label="Card shape" gap={8} justifyContent="center">
          <Chip selected={shape === "story"} disabled={busy} onPress={pick("story")}>
            Story
          </Chip>
          <Chip selected={shape === "square"} disabled={busy} onPress={pick("square")}>
            Square
          </Chip>
        </XStack>
        <Button label="Share" onPress={onShare} loading={busy} />
        {onDownload ? (
          <Button label="Download image" variant="secondary" disabled={busy} onPress={onDownload} />
        ) : null}
        {onCopyLink ? (
          <Button
            label="Copy link"
            variant="secondary"
            disabled={busy && !copyLinkAlwaysOn}
            onPress={onCopyLink}
          />
        ) : null}
        {message ? (
          <Text
            role={error ? "alert" : "status"}
            textAlign="center"
            color={error ? "$danger" : "$textMuted"}
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.bodySm}
            lineHeight={textLineHeight(18)}
          >
            {message}
          </Text>
        ) : null}
      </YStack>
    </Sheet>
  );
}
