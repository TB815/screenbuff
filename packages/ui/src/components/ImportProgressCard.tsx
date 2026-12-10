import { View, YStack } from "tamagui";
import { fontSize, radius } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";

export interface ImportProgressCardProps {
  /** The plain-language status line, e.g. "Importing: 40 of 100 done". */
  summary: string;
  done: number;
  total: number;
  running: boolean;
  /** Shown as a "Stop import" button while running. */
  onCancel?: () => void;
}

/** How an import is going: a status line, a progress bar, and a way to stop it while it runs. */
export function ImportProgressCard({
  summary,
  done,
  total,
  running,
  onCancel,
}: ImportProgressCardProps) {
  const safeTotal = Math.max(0, total);
  const safeDone = Math.min(Math.max(0, done), safeTotal);
  const percent = safeTotal > 0 ? Math.round((safeDone / safeTotal) * 100) : 0;
  return (
    <YStack gap={12} padding={16} borderRadius={radius.lg} backgroundColor="$surface1">
      <Body fontSize={fontSize.body}>{summary}</Body>
      <View
        role="progressbar"
        aria-label="Import progress"
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={safeDone}
        height={8}
        borderRadius={radius.pill}
        backgroundColor="$surface3"
        overflow="hidden"
      >
        <View height={8} width={`${percent}%`} backgroundColor="$accent" />
      </View>
      {running && onCancel ? (
        <Button label="Stop import" variant="secondary" onPress={onCancel} />
      ) : null}
    </YStack>
  );
}
