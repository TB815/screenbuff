import { track } from "@screenbuff/analytics";
import { imageUrl } from "@screenbuff/catalog";
import {
  heldFormNotes,
  heldFormText,
  localToday,
  logBeingEdited,
  logFromForm,
  logSheetStartsWithChoice,
  previousLogSummary,
  rewatchDefault,
  SAVE_FAILED_COPY,
  safetyErrorCopy,
  saveLog,
  seasonName,
  WATCHED_ON_COPY,
  watchedOnProblem,
  type Log,
  type LogKind,
} from "@screenbuff/db";
import {
  Body,
  Button,
  Chip,
  HeldNote,
  IconButton,
  Poster,
  RatingInput,
  Sheet,
  Switch,
  TextArea,
  TextField,
} from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { supabase } from "../lib/supabase";

export type LogTarget = {
  id: number;
  name: string;
  media_type: string;
  poster_path: string | null;
  number_of_seasons: number | null;
};

export interface LogSheetProps {
  title: LogTarget;
  kind: LogKind;
  /** For kind "season": the season being reviewed. */
  season?: { id: number; season_number: number; name: string | null };
  /** The log to edit (your show or season review). Opens prefilled. */
  existing?: Log | null;
  /** Movies only: your latest log, so the sheet offers "Edit last log" or "Log again". */
  previous?: Log | null;
  onClose(): void;
  /** `created` is false when an existing log was edited. */
  onSaved(log: Log, created: boolean): void;
}

/**
 * "What did you think?" as a bottom sheet (ui_kits/mobile/LogSheet.jsx), with the same fields,
 * rules and words as the web's LogDialog: rate (required), when you watched, an optional
 * review, and the spoiler, rewatch and like toggles. Shows also ask how far you've watched.
 */
export function LogSheet(props: LogSheetProps) {
  const { title, kind, previous, onClose } = props;
  const [choice, setChoice] = useState<"edit" | "again" | null>(
    logSheetStartsWithChoice(kind, props.existing, previous) ? null : "edit",
  );
  const existing = logBeingEdited(kind, choice, props.existing, previous);

  return (
    <Sheet open title="What did you think?" onClose={onClose}>
      <YStack gap={16} paddingTop={4}>
        <XStack alignItems="center" gap={12}>
          <Poster
            title={title.name}
            kind={title.media_type === "tv" ? "tv" : "film"}
            imageUrl={imageUrl(title.poster_path, "w185")}
            size="sm"
          />
          <YStack flex={1}>
            <Body fontWeight="700" fontSize={17}>
              {title.name}
            </Body>
            {props.season ? (
              <Body color="$textMuted" fontSize={13}>
                {seasonName(props.season)}
              </Body>
            ) : null}
          </YStack>
        </XStack>
        {choice === null && previous ? (
          <YStack gap={12}>
            <Body color="$textSoft">{previousLogSummary(previous)}</Body>
            <Button label="Edit last log" variant="secondary" onPress={() => setChoice("edit")} />
            <Button label="Log again" onPress={() => setChoice("again")} />
          </YStack>
        ) : (
          <LogForm {...props} existing={existing} rewatchDefault={rewatchDefault(kind, previous)} />
        )}
      </YStack>
    </Sheet>
  );
}

function LogForm({
  title,
  kind,
  season,
  existing: current,
  rewatchDefault: rewatchStart,
  onSaved,
}: LogSheetProps & { existing: Log | null; rewatchDefault: boolean }) {
  const today = localToday();
  // The screen behind can load again while this is open. The form stays with the log it opened with,
  // so it never saves over a different log, or over words that changed meanwhile.
  const [existing] = useState(current);
  // Words that are still being checked, or were removed, are theirs too: a blank form would erase them.
  const opened = heldFormText(existing?.review, existing?.held);
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [watchedOn, setWatchedOn] = useState(existing?.watched_on ?? today);
  const [review, setReview] = useState(opened);
  const [spoilers, setSpoilers] = useState(existing?.contains_spoilers ?? false);
  const [rewatch, setRewatch] = useState(existing?.is_rewatch ?? rewatchStart);
  const [liked, setLiked] = useState(existing?.liked ?? false);
  const [through, setThrough] = useState<number | null>(existing?.watched_through_season ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const hasText = review.trim().length > 0;
  // Phones type the day ("2026-11-25"); the web has a date picker that only gives real days.
  const dayProblem = watchedOnProblem(watchedOn.trim(), today);
  const seasons = title.number_of_seasons ?? 0;

  async function save() {
    if (rating === null || dayProblem) return;
    setBusy(true);
    setError(undefined);
    const { input, event } = logFromForm(
      {
        titleId: title.id,
        mediaType: title.media_type,
        kind,
        seasonId: season?.id,
        watchedOn: watchedOn.trim(),
        rating,
        review,
        spoilers,
        rewatch,
        liked,
        through,
      },
      !existing,
      opened,
    );
    try {
      const log = await saveLog(supabase(), input, existing?.id);
      // Only new logs count (not edits), and only yes/no details: never the title or review text.
      if (event) track("title_logged", { ...event });
      onSaved(log, !existing);
    } catch (e) {
      setBusy(false);
      setError(safetyErrorCopy(e, { fallback: SAVE_FAILED_COPY }));
    }
  }

  return (
    <YStack gap={16}>
      <RatingInput value={rating} onChange={setRating} />
      <TextField
        label="Watched on"
        value={watchedOn}
        onChangeText={setWatchedOn}
        error={dayProblem ? WATCHED_ON_COPY[dayProblem] : undefined}
        keyboardType="numbers-and-punctuation"
        autoCapitalize="none"
        autoCorrect={false}
        testID="watched-on"
      />
      {kind === "show" && seasons > 0 ? (
        <YStack gap={8}>
          <Body fontWeight="600" fontSize={14}>
            Watched through season
          </Body>
          <XStack flexWrap="wrap" gap={8}>
            <Chip selected={through === null} onPress={() => setThrough(null)}>
              Not saying
            </Chip>
            {Array.from({ length: seasons }, (_, i) => (
              <Chip key={i + 1} selected={through === i + 1} onPress={() => setThrough(i + 1)}>
                {`Season ${i + 1}`}
              </Chip>
            ))}
          </XStack>
        </YStack>
      ) : null}
      <TextArea
        label="Review"
        review
        rows={3}
        placeholder="Add a review (optional)"
        value={review}
        onChange={setReview}
        testID="review"
      />
      {review === opened ? <HeldNote notes={heldFormNotes(existing?.held)} /> : null}
      {hasText ? (
        <Switch label="Contains spoilers" checked={spoilers} onChange={setSpoilers} />
      ) : null}
      <Switch label="I've seen this before" checked={rewatch} onChange={setRewatch} />
      <XStack alignItems="center" gap={4} marginLeft={-10}>
        <IconButton icon="heart" label="Like" active={liked} onPress={() => setLiked(!liked)} />
        <Body color="$textMuted" fontSize={14}>
          {liked ? "You liked it" : "Like it?"}
        </Body>
      </XStack>
      {error ? (
        <Body role="alert" color="$danger">
          {error}
        </Body>
      ) : null}
      <Button
        label="Save"
        loading={busy}
        disabled={rating === null || dayProblem !== null}
        onPress={() => void save()}
      />
    </YStack>
  );
}
