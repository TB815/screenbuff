"use client";

import { heldNotes, type Top5EditorPick } from "@screenbuff/db";
import { Button, CoachMark, Heading, Top5List } from "@screenbuff/ui";
import { YStack } from "tamagui";
import { ShareButton } from "../ShareButton";

/**
 * Your Top 5 for a show you've rated: the ranked list with "Edit your Top 5", or "Pick your
 * Top 5" when it's empty. Right after your first rating of the show, a tip points at it.
 */
export function MyTop5({
  show,
  picks,
  coach,
  onDismissCoach,
  onEdit,
  share,
}: {
  show: string;
  picks: Top5EditorPick[];
  coach: boolean;
  onDismissCoach(): void;
  onEdit(): void;
  /** Your show log (the card is of its Top 5) and the show page it links to. */
  share?: { logId: number; path: string };
}) {
  return (
    <YStack gap={12} maxWidth={480}>
      <Heading render="h2" fontSize={20}>
        Your Top 5
      </Heading>
      {picks.length > 0 ? (
        <Top5List
          show={show}
          episodes={picks.map((p) => ({
            title: p.title,
            code: p.code,
            note: p.note,
            notes: heldNotes(p.held),
          }))}
        />
      ) : null}
      {picks.length > 0 && share ? (
        <YStack alignSelf="flex-start">
          <ShareButton
            card={{ kind: "top5", logId: share.logId }}
            path={share.path}
            label="Share your Top 5"
          />
        </YStack>
      ) : null}
      <YStack alignSelf="flex-start">
        <Button
          label={picks.length > 0 ? "Edit your Top 5" : "Pick your Top 5"}
          variant={picks.length > 0 ? "secondary" : "primary"}
          onPress={onEdit}
        />
      </YStack>
      {coach ? (
        <CoachMark title="Pick your Top 5" onDismiss={onDismissCoach}>
          You just rated a show. Rank your five favorite episodes and see how fans voted.
        </CoachMark>
      ) : null}
    </YStack>
  );
}
