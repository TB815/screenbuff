"use client";

import { track } from "@screenbuff/analytics";
import {
  episodeName,
  HELD_REMOVED_COPY,
  SAVE_FAILED_COPY,
  safetyErrorCopy,
  saveTop5,
  seasonName,
  Top5Error,
  TOP5_PROBLEM_COPY,
  top5EditorDraft,
  top5Payload,
  validateTop5,
  type SeasonWithEpisodes,
  type Top5EditorPick,
} from "@screenbuff/db";
import {
  Body,
  Button,
  episodeCode,
  fontFamilies,
  HeldNote,
  Sheet,
  Tabs,
  Top5Editor,
  type Top5EditorEpisode,
} from "@screenbuff/ui";
import { useState } from "react";
import { Button as TamaguiButton, Text, XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";

export interface Top5DialogProps {
  show: { id: number; name: string };
  seasons: SeasonWithEpisodes[];
  /** Your saved picks, in rank order. */
  initial: Top5EditorPick[];
  onClose(): void;
  onSaved(): void;
}

/** "Your Top 5": rank up to five episodes. Empty slots open the episode picker. */
export function Top5Dialog({ show, seasons, initial, onClose, onSaved }: Top5DialogProps) {
  const [draft] = useState(() => top5EditorDraft(initial));
  const [picks, setPicks] = useState<Top5EditorEpisode[]>(draft);
  // A note that was removed is still in its field, as it was.
  const removedNotes = draft.filter(
    (d) => d.held?.state === "removed" && picks.some((p) => p.id === d.id && p.note === d.note),
  );
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function save() {
    const payload = top5Payload(picks);
    const check = validateTop5(payload);
    if (!check.ok) {
      setError(TOP5_PROBLEM_COPY[check.reason]);
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await saveTop5(createClient(), show.id, payload);
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof Top5Error
          ? TOP5_PROBLEM_COPY[e.reason]
          : safetyErrorCopy(e, { fallback: SAVE_FAILED_COPY }),
      );
      return;
    }
    track("top5_saved", { count: payload.length });
    onSaved();
  }

  return (
    <Sheet open title="Your Top 5" onClose={onClose}>
      {picking ? (
        <EpisodePicker
          seasons={seasons}
          picked={new Set(picks.map((p) => p.id))}
          onPick={(episode) => {
            setPicks([...picks, episode]);
            setPicking(false);
          }}
          onBack={() => setPicking(false)}
        />
      ) : (
        <YStack gap={16} paddingTop={8}>
          <Body color="$textMuted">
            Rank your five favorite episodes of{" "}
            <Body fontWeight="600" color="$text">
              {show.name}
            </Body>
            .
          </Body>
          <Top5Editor
            episodes={picks}
            onChange={(next) => {
              setError(undefined);
              setPicks(next);
            }}
            onAdd={() => setPicking(true)}
          />
          <HeldNote
            lines={removedNotes.map((d) => `Your note on ${d.title}: ${HELD_REMOVED_COPY}`)}
          />
          {error ? (
            <Body role="alert" color="$danger">
              {error}
            </Body>
          ) : null}
          <Button label="Save Top 5" loading={busy} onPress={() => void save()} />
        </YStack>
      )}
    </Sheet>
  );
}

/** Season tabs, then that season's episodes. Episodes already in your Top 5 can't be picked again. */
function EpisodePicker({
  seasons,
  picked,
  onPick,
  onBack,
}: {
  seasons: SeasonWithEpisodes[];
  picked: Set<number>;
  onPick(episode: Top5EditorEpisode): void;
  onBack(): void;
}) {
  const [tab, setTab] = useState(seasons[0] ? seasonName(seasons[0]) : "");
  const season = seasons.find((s) => seasonName(s) === tab) ?? seasons[0];

  return (
    <YStack gap={12} paddingTop={8}>
      <XStack>
        <Button label="Back to your Top 5" variant="ghost" onPress={onBack} />
      </XStack>
      {seasons.length === 0 ? (
        <Body color="$textMuted">No episodes listed yet.</Body>
      ) : (
        <>
          <Tabs items={seasons.map(seasonName)} value={tab} onChange={setTab} />
          <YStack role="list" aria-label={tab}>
            {(season?.episodes ?? []).map((ep) => {
              const code = episodeCode(ep.season_number, ep.episode_number);
              const name = episodeName(ep);
              const taken = picked.has(ep.id);
              return (
                <TamaguiButton
                  key={ep.id}
                  role="button"
                  aria-label={`${code}, ${name}${taken ? ", already in your Top 5" : ""}`}
                  aria-disabled={taken}
                  disabled={taken}
                  onPress={
                    taken ? undefined : () => onPick({ id: ep.id, title: name, code, note: null })
                  }
                  minHeight={48}
                  height="auto"
                  paddingHorizontal={4}
                  flexDirection="row"
                  justifyContent="flex-start"
                  alignItems="center"
                  gap={14}
                  borderWidth={0}
                  borderBottomWidth={1}
                  borderBottomColor="$border"
                  borderRadius={0}
                  backgroundColor={{ default: "transparent", hover: "$surface2" }}
                  opacity={taken ? 0.45 : 1}
                  cursor={taken ? "default" : "pointer"}
                >
                  <Text color="$textMuted" fontFamily={fontFamilies.mono} fontSize={13} width={56}>
                    {code}
                  </Text>
                  <Text color="$text" fontFamily={fontFamilies.ui} fontSize={15} flex={1}>
                    {name}
                  </Text>
                </TamaguiButton>
              );
            })}
          </YStack>
        </>
      )}
    </YStack>
  );
}
