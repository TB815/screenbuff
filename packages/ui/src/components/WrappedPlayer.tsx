import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, layout } from "../tokens";
import { Button } from "./Button";
import { focusRing } from "./focus";
import { Icon } from "./Icon";
import { WrappedCard } from "./WrappedCard";

/** Shape-compatible with WrappedSlide in @screenbuff/db. */
export interface WrappedSlideData {
  tone: "accent" | "surface" | "sticker";
  overline: string;
  value: string;
  label: string;
  sticker?: string;
  last?: true;
}

export interface WrappedPlayerProps {
  slides: WrappedSlideData[];
  onClose: () => void;
  /** Called with the zero-based index of the slide on screen. */
  onShare: (slideIndex: number) => void;
}

/**
 * The year-in-review story: tap the right 65% to go on, the left 35% to go back, the arrow keys
 * (and Escape to close) on the web. Going on from the last slide closes it.
 */
export function WrappedPlayer({ slides, onClose, onShare }: WrappedPlayerProps) {
  const [index, setIndex] = useState(0);
  const count = slides.length;
  const last = count - 1;

  const go = useRef({ next: () => {}, prev: () => {} });
  go.current = {
    prev: () => setIndex((i) => Math.max(0, i - 1)),
    next: () => (index >= last ? onClose() : setIndex(index + 1)),
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      // A dialog opened on top of the player (the share sheet) keeps its own keys.
      if ((e.target as Element | null)?.closest?.('[role="dialog"]')) return;
      if (e.key === "Escape") onCloseRef.current();
      else if (e.key === "ArrowRight") go.current.next();
      else if (e.key === "ArrowLeft") go.current.prev();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  if (count === 0) return null;
  const at = Math.min(index, last);
  const slide = slides[at]!;
  const zones = {
    position: "absolute",
    top: 0,
    bottom: 0,
    zIndex: 1,
    borderWidth: 0,
    backgroundColor: "transparent",
    cursor: "pointer",
  } as const;

  return (
    <View
      // "fixed" is web-only; the type only lists absolute and relative.
      position={(Platform.OS === "web" ? "fixed" : "absolute") as "absolute"}
      top={0}
      left={0}
      right={0}
      bottom={0}
      zIndex={250}
      backgroundColor="$bg"
      paddingTop={56}
      paddingHorizontal={12}
      paddingBottom={20}
    >
      <XStack alignItems="center" gap={8} paddingHorizontal={4} paddingBottom={12}>
        <XStack flex={1} gap={4} role="img" aria-label={`Slide ${at + 1} of ${count}`}>
          {slides.map((_, k) => (
            <View
              key={k}
              flex={1}
              height={4}
              borderRadius={2}
              backgroundColor={k <= at ? "$text" : "$surface3"}
            />
          ))}
        </XStack>
        <TamaguiButton
          role="button"
          aria-label="Close"
          onPress={onClose}
          width={layout.tapMin}
          height={layout.tapMin}
          marginRight={-8}
          alignItems="center"
          justifyContent="center"
          borderWidth={0}
          backgroundColor="transparent"
          cursor="pointer"
          {...focusRing}
        >
          <Icon name="x" size={20} color="$text" />
        </TamaguiButton>
      </XStack>
      <View flex={1} minHeight={0} position="relative">
        <WrappedCard
          key={at}
          tone={slide.tone}
          overline={slide.overline}
          value={slide.value}
          label={slide.label}
          sticker={slide.sticker}
        />
        <TamaguiButton
          role="button"
          aria-label="Previous"
          onPress={() => go.current.prev()}
          left={0}
          width="35%"
          {...zones}
          {...focusRing}
        />
        <TamaguiButton
          role="button"
          aria-label="Next"
          onPress={() => go.current.next()}
          right={0}
          width="65%"
          {...zones}
          {...focusRing}
        />
        {slide.last ? (
          // A later sibling with a higher zIndex than the tap zones, so it stays tappable on a phone.
          <View position="absolute" left={32} bottom={32} zIndex={2}>
            <Button label="Share your Wrapped" variant="secondary" onPress={() => onShare(at)} />
          </View>
        ) : null}
      </View>
      <YStack alignItems="center" gap={4} paddingTop={12}>
        <Button label="Share this slide" variant="ghost" onPress={() => onShare(at)} />
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.caption}
          lineHeight={textLineHeight(16)}
        >
          Tap to continue
        </Text>
      </YStack>
    </View>
  );
}
