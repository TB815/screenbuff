import { Platform } from "react-native";
import { Button as TamaguiButton, Text, View, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { DragHandle } from "./DragHandle";
import { focusRing } from "./focus";
import { IconButton } from "./IconButton";
import { MiniPoster } from "./MiniPoster";
import { RankNumeral } from "./RankNumeral";
import { TextLink } from "./TextLink";

export interface ListEntryRowProps {
  /** Shown as a big number for ranked lists. */
  rank?: number;
  title: string;
  kind: "film" | "tv";
  imageUrl?: string | null;
  /** e.g. "2019". */
  year?: string;
  /** The list owner's note on this title. */
  note: string | null;
  /** Who added it, without the @ (collaborative lists show "added by @name"). */
  addedBy?: string | null;
  /** The title's page: makes the title a link on the web. */
  href?: string;
  /** What pressing the title does on phones, which have no address bar. */
  onPressTitle?: () => void;
  /** Owner view: shows the controls. */
  editable: boolean;
  /** Leave out on the first row. */
  onMoveUp?: () => void;
  /** Leave out on the last row. */
  onMoveDown?: () => void;
  /** Holds the move buttons while a move is being saved. */
  moveDisabled?: boolean;
  onRemove?: () => void;
  onEditNote?: () => void;
  /** Phones: the drag reports how far the row has moved, and where it was let go. Lists wire these like Top5Editor. */
  onDragMove?: (dy: number) => void;
  onDragEnd?: (dy: number) => void;
  /** How far to shift the row while it is being dragged (the list owns this). */
  dragOffset?: number;
}

/** One title in a list: poster, title, the owner's note, and (for the owner) reorder, remove and edit-note controls. */
export function ListEntryRow({
  rank,
  title,
  kind,
  imageUrl,
  year,
  note,
  addedBy,
  href,
  onPressTitle,
  editable,
  onMoveUp,
  onMoveDown,
  moveDisabled,
  onRemove,
  onEditNote,
  onDragMove,
  onDragEnd,
  dragOffset,
}: ListEntryRowProps) {
  const native = Platform.OS !== "web";
  const dragging = dragOffset != null;
  return (
    <XStack
      role="listitem"
      alignItems="center"
      gap={10}
      paddingVertical={8}
      paddingLeft={editable && native && onDragEnd ? 0 : 10}
      paddingRight={2}
      borderRadius={radius.md}
      backgroundColor="$surface2"
      zIndex={dragging ? 1 : 0}
      opacity={dragging ? 0.9 : 1}
      transform={dragging ? [{ translateY: dragOffset }] : undefined}
    >
      {editable && native && onDragEnd ? (
        <DragHandle
          testID="list-entry-drag-handle"
          onMove={(dy) => onDragMove?.(dy)}
          onDrop={onDragEnd}
        />
      ) : null}
      {rank != null ? <RankNumeral rank={rank} size={40} /> : null}
      <MiniPoster url={imageUrl} letter={title} />
      <YStack flex={1} minWidth={0} gap={2}>
        <Text
          color="$text"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(20)}
          fontWeight={fontWeight.semibold}
        >
          {href ? (
            <TextLink href={href} onPress={onPressTitle} color="$text">
              {title}
            </TextLink>
          ) : (
            title
          )}
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.mono}
            fontSize={fontSize.label}
            letterSpacing={1}
          >
            {kind === "tv" ? "  TV" : "  FILM"}
          </Text>
        </Text>
        {year ? (
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.caption}
            lineHeight={textLineHeight(16)}
          >
            {year}
          </Text>
        ) : null}
        {note ? (
          <Text
            color="$textSoft"
            fontFamily={fontFamilies.review}
            fontStyle="italic"
            fontSize={fontSize.reviewSm}
            lineHeight={textLineHeight(Math.round(fontSize.reviewSm * 1.5))}
          >
            {note}
          </Text>
        ) : null}
        {addedBy ? (
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.caption}
            lineHeight={textLineHeight(16)}
          >
            {`added by @${addedBy}`}
          </Text>
        ) : null}
        {editable && onEditNote ? (
          <TamaguiButton
            role="button"
            aria-label={`Edit note for ${title}`}
            onPress={onEditNote}
            alignSelf="flex-start"
            minHeight={layout.tapMin}
            height="auto"
            paddingHorizontal={0}
            borderWidth={0}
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
              {note ? "Edit note" : "Add a note"}
            </Text>
          </TamaguiButton>
        ) : null}
      </YStack>
      {editable ? (
        <XStack alignItems="center">
          {onMoveUp ? (
            <IconButton
              icon="chevron-up"
              label={`Move ${title} up`}
              onPress={onMoveUp}
              disabled={moveDisabled}
            />
          ) : (
            <View width={layout.tapMin} />
          )}
          {onMoveDown ? (
            <IconButton
              icon="chevron-down"
              label={`Move ${title} down`}
              onPress={onMoveDown}
              disabled={moveDisabled}
            />
          ) : (
            <View width={layout.tapMin} />
          )}
          {onRemove ? <IconButton icon="x" label={`Remove ${title}`} onPress={onRemove} /> : null}
        </XStack>
      ) : null}
    </XStack>
  );
}
