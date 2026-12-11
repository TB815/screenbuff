import { useState } from "react";
import { Button as TamaguiButton, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";
import { CheckboxRow } from "./CheckboxRow";
import { focusRing } from "./focus";

export type ModStrike = "warn" | "limit" | "suspend" | "ban";
/** What one tap does: take the thing down and/or add a strike (matches the data layer's act()). */
export interface ModDecision {
  remove: boolean;
  strike: ModStrike | null;
}

export interface ModActionBarProps {
  /** Who the action lands on, without the @ (used in the confirm question). */
  username: string;
  /** The next step on the strike ladder. */
  suggested?: ModStrike | null;
  /** True while an action is being saved: presses are ignored. */
  busy?: boolean;
  /** Remove and/or strike, in one call. */
  onAction: (decision: ModDecision) => void;
  /** Close the case with no action. */
  onDismiss: () => void;
}

const STRIKES: { id: ModStrike; label: string }[] = [
  { id: "warn", label: "Warn" },
  { id: "limit", label: "Limit 7 days" },
  { id: "suspend", label: "Suspend 14 days" },
  { id: "ban", label: "Ban" },
];

/** The moderation buttons for one case: one column, 44pt tall, with a confirm step for Suspend and Ban. */
export function ModActionBar({
  username,
  suggested,
  busy = false,
  onAction,
  onDismiss,
}: ModActionBarProps) {
  const [confirming, setConfirming] = useState<"suspend" | "ban" | null>(null);
  const [alsoRemove, setAlsoRemove] = useState(false);

  if (confirming) {
    const question =
      confirming === "ban" ? `Ban @${username} for good?` : `Suspend @${username} for 14 days?`;
    return (
      <YStack gap={12}>
        <Body role="alert">{question}</Body>
        <Button
          label={confirming === "ban" ? "Yes, ban" : "Yes, suspend"}
          disabled={busy}
          onPress={() => {
            setConfirming(null);
            onAction({ remove: alsoRemove, strike: confirming });
          }}
        />
        <Button label="Cancel" variant="secondary" onPress={() => setConfirming(null)} />
      </YStack>
    );
  }

  const row = (
    id: string,
    label: string,
    isSuggested: boolean,
    onPress: () => void,
    danger = false,
  ) => (
    <TamaguiButton
      key={id}
      role="button"
      aria-label={isSuggested ? `${label}, suggested` : label}
      aria-disabled={busy}
      disabled={busy}
      onPress={busy ? undefined : onPress}
      minHeight={layout.tapMin}
      height="auto"
      paddingHorizontal={16}
      flexDirection="row"
      alignItems="center"
      justifyContent="space-between"
      gap={8}
      borderWidth={isSuggested ? 2 : 0}
      borderColor="$accent"
      borderRadius={radius.md}
      backgroundColor={{ default: "$surface3", hover: "$border", press: "$borderStrong" }}
      opacity={busy ? 0.4 : 1}
      cursor={busy ? "default" : "pointer"}
      {...focusRing}
    >
      <Text
        color={danger ? "$danger" : "$text"}
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.body}
        lineHeight={textLineHeight(20)}
        fontWeight={fontWeight.semibold}
      >
        {label}
      </Text>
      {isSuggested ? (
        <XStack
          paddingHorizontal={8}
          height={22}
          alignItems="center"
          borderRadius={radius.pill}
          backgroundColor="$accentSoft"
        >
          <Text
            color="$accent"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.caption}
            lineHeight={textLineHeight(16)}
            fontWeight={fontWeight.semibold}
          >
            Suggested
          </Text>
        </XStack>
      ) : null}
    </TamaguiButton>
  );

  return (
    <YStack gap={8}>
      {row("dismiss", "Dismiss", false, onDismiss)}
      {row("remove", "Remove", false, () => onAction({ remove: true, strike: null }), true)}
      <CheckboxRow
        label="Also remove it when adding a strike"
        checked={alsoRemove}
        disabled={busy}
        onChange={setAlsoRemove}
      />
      {STRIKES.map(({ id, label }) =>
        row(
          id,
          label,
          suggested === id,
          () =>
            id === "suspend" || id === "ban"
              ? setConfirming(id)
              : onAction({ remove: alsoRemove, strike: id }),
          id === "ban",
        ),
      )}
    </YStack>
  );
}
