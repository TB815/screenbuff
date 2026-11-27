"use client";

import { Button, Sheet } from "@screenbuff/ui";
import { YStack } from "tamagui";

/** "Unfollow @u?" with Unfollow and Cancel, shown when you press Following. */
export function UnfollowDialog({
  username,
  open,
  onUnfollow,
  onCancel,
}: {
  username: string;
  open: boolean;
  onUnfollow: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet open={open} title={`Unfollow @${username}?`} onClose={onCancel}>
      <YStack gap={12} paddingTop={8}>
        <Button label="Unfollow" onPress={onUnfollow} />
        <Button label="Cancel" variant="secondary" onPress={onCancel} />
      </YStack>
    </Sheet>
  );
}
