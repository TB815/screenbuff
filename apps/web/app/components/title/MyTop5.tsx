"use client";

import { Button, CoachMark, Heading, Top5List, type Top5EditorEpisode } from "@screenbuff/ui";
import { YStack } from "tamagui";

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
}: {
  show: string;
  picks: Top5EditorEpisode[];
  coach: boolean;
  onDismissCoach(): void;
  onEdit(): void;
}) {
  return (
    <YStack gap={12} maxWidth={480}>
      <Heading render="h2" fontSize={20}>
        Your Top 5
      </Heading>
      {picks.length > 0 ? (
        <Top5List
          show={show}
          episodes={picks.map((p) => ({ title: p.title, code: p.code, note: p.note }))}
        />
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
