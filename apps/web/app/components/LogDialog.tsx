"use client";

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
  type Log,
  WATCHED_ON_COPY,
  watchedOnProblem,
} from "@screenbuff/db";
import {
  Body,
  Button,
  fontFamilies,
  HeldNote,
  IconButton,
  Poster,
  RatingInput,
  Sheet,
  Switch,
  TextArea,
} from "@screenbuff/ui";
import { useState, type CSSProperties } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";

export type LogTarget = {
  id: number;
  name: string;
  media_type: string;
  poster_path: string | null;
  number_of_seasons: number | null;
};

export interface LogDialogProps {
  title: LogTarget;
  kind: "movie" | "show" | "season";
  /** For kind "season": the season being reviewed. */
  season?: { id: number; season_number: number; name: string | null };
  /** The log to edit (your show or season review). Opens prefilled. */
  existing?: Log | null;
  /** Movies only: your latest log, so the dialog offers "Edit last log" or "Log again". */
  previous?: Log | null;
  onClose(): void;
  /** `created` is false when an existing log was edited. */
  onSaved(log: Log, created: boolean): void;
}

// The native date and season pickers, styled like the design system's fields.
const field: CSSProperties = {
  boxSizing: "border-box",
  height: 44,
  padding: "0 12px",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--surface1)",
  color: "var(--text)",
  font: `400 15px ${fontFamilies.ui}`,
  colorScheme: "dark light",
};

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: string }) {
  return (
    <label htmlFor={htmlFor} style={{ display: "block" }}>
      <Body fontWeight="600" fontSize={14}>
        {children}
      </Body>
    </label>
  );
}

/**
 * "What did you think?": rate (required), when you watched, an optional review, and the
 * spoiler, rewatch and like toggles. Shows also ask how far you've watched.
 */
export function LogDialog(props: LogDialogProps) {
  const { title, kind, previous, onClose } = props;
  // A movie you've logged before: edit that log, or add a new one (a rewatch).
  const [choice, setChoice] = useState<"edit" | "again" | null>(
    logSheetStartsWithChoice(kind, props.existing, previous) ? null : "edit",
  );
  const existing = logBeingEdited(kind, choice, props.existing, previous);

  return (
    <Sheet open title="What did you think?" onClose={onClose}>
      <YStack gap={16} paddingTop={8}>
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
  existing,
  rewatchDefault,
  onSaved,
}: LogDialogProps & { existing: Log | null; rewatchDefault: boolean }) {
  const today = localToday();
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null);
  const [watchedOn, setWatchedOn] = useState(existing?.watched_on ?? today);
  // Words that are still being checked, or were removed, are theirs too: a blank form would erase them.
  const opened = heldFormText(existing?.review, existing?.held);
  const [review, setReview] = useState(opened);
  const [spoilers, setSpoilers] = useState(existing?.contains_spoilers ?? false);
  const [rewatch, setRewatch] = useState(existing?.is_rewatch ?? rewatchDefault);
  const [liked, setLiked] = useState(existing?.liked ?? false);
  const [through, setThrough] = useState<number | null>(existing?.watched_through_season ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const hasText = review.trim().length > 0;
  // The browser's date field gives a full day or nothing; a cleared field can't be saved.
  const dayProblem = watchedOnProblem(watchedOn, today);
  const future = dayProblem === "future";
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
        watchedOn,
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
      const log = await saveLog(createClient(), input, existing?.id);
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
      <YStack gap={6}>
        <FieldLabel htmlFor="log-watched-on">Watched on</FieldLabel>
        <input
          id="log-watched-on"
          type="date"
          value={watchedOn}
          max={today}
          onChange={(e) => setWatchedOn(e.target.value)}
          style={field}
        />
        {future ? (
          <Body role="alert" color="$danger" fontSize={13}>
            {WATCHED_ON_COPY.future}
          </Body>
        ) : null}
      </YStack>
      {kind === "show" && seasons > 0 ? (
        <YStack gap={6}>
          <FieldLabel htmlFor="log-through">Watched through season</FieldLabel>
          <select
            id="log-through"
            value={through ?? ""}
            onChange={(e) => setThrough(e.target.value ? Number(e.target.value) : null)}
            style={field}
          >
            <option value="">Not saying</option>
            {Array.from({ length: seasons }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {`Season ${i + 1}`}
              </option>
            ))}
          </select>
        </YStack>
      ) : null}
      <TextArea
        label="Review"
        review
        rows={4}
        placeholder="Add a review (optional)"
        value={review}
        onChange={setReview}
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
