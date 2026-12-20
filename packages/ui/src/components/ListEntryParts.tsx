// The pieces of a list row, which the web and phones lay out differently (see ListEntryRow).
import { Button as TamaguiButton, Text, View, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout } from "../tokens";
import { focusRing } from "./focus";
import { HeldNote } from "./HeldNote";
import { IconButton } from "./IconButton";
import type { ListEntryRowProps } from "./ListEntryRow";
import { TextLink } from "./TextLink";

/** The title and its FILM or TV tag. With `href`, the title is a link. */
export function EntryTitle({
  title,
  kind,
  href,
  onPressTitle,
}: Pick<ListEntryRowProps, "title" | "kind" | "href" | "onPressTitle">) {
  return (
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
  );
}

/** The year, when known. */
export function EntryYear({ year }: Pick<ListEntryRowProps, "year">) {
  if (!year) return null;
  return (
    <Text
      color="$textMuted"
      fontFamily={fontFamilies.ui}
      fontSize={fontSize.caption}
      lineHeight={textLineHeight(16)}
    >
      {year}
    </Text>
  );
}

/** The note (and whether only you can see it) and who added it, when there are any. */
export function EntryNotes({
  note,
  notes = [],
  addedBy,
}: Pick<ListEntryRowProps, "note" | "notes" | "addedBy">) {
  return (
    <>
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
      <HeldNote lines={notes} />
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
    </>
  );
}

/** "Add a note" or "Edit note". */
export function EditNoteButton({
  title,
  note,
  onEditNote,
}: Pick<ListEntryRowProps, "title" | "note" | "onEditNote">) {
  if (!onEditNote) return null;
  return (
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
  );
}

/** Move up, move down and remove. */
export function EntryControls({
  title,
  onMoveUp,
  onMoveDown,
  moveDisabled,
  onRemove,
}: Pick<ListEntryRowProps, "title" | "onMoveUp" | "onMoveDown" | "moveDisabled" | "onRemove">) {
  return (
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
  );
}
