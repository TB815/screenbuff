import { YStack } from "tamagui";
import { Body } from "./Body";
import { Button } from "./Button";
import { Sheet } from "./Sheet";

/** Asked before a private account goes public: that shows everything and can't be taken back. */
export function MakePublicSheet({
  open,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet open={open} title="Make your account public?" onClose={onCancel}>
      <YStack gap={12} paddingTop={8}>
        <Body color="$textSoft">
          Anyone will be able to see your activity, and people waiting to follow you will be
          approved.
        </Body>
        <Button label="Make public" onPress={onConfirm} />
        <Button label="Cancel" variant="secondary" onPress={onCancel} />
      </YStack>
    </Sheet>
  );
}
