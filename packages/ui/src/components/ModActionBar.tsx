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
  /**
   * "report": something people reported. "check": an automatic check to approve or remove (a strike
   * always comes with removing). "risk": a check of someone who may be at risk, with no strikes at all.
   * "removed": a check already took it down, so only a strike is left.
   */
  kind?: "report" | "check" | "risk" | "removed";
  /** Who the action lands on, without the @ (used in the confirm question). */
  username: string;
  /** The next step on the strike ladder. */
  suggested?: ModStrike | null;
  /** True while an action is being saved: presses are ignored. */
  busy?: boolean;
  /** Remove and/or strike, in one call. */
  onAction: (decision: ModDecision) => void;
  /** Close the case with no action ("Dismiss"), or "Approve" a check. */
  onDismiss: () => void;
}

const STRIKES: { id: ModStrike; label: string }[] = [
  { id: "warn", label: "Warn" },
  { id: "limit", label: "Limit 7 days" },
  { id: "suspend", label: "Suspend 14 days" },
  { id: "ban", label: "Ban" },
];

const WITH_REMOVE: Record<ModStrike, string> = {
  warn: "Remove and warn",
  limit: "Remove and limit 7 days",
  suspend: "Remove and suspend 14 days",
  ban: "Remove and ban",
};

/** The moderation buttons for one case: one column, 44pt tall, with a confirm step for Suspend and Ban. */
export function ModActionBar({
  kind = "report",
  username,
  suggested,
  busy = false,
  onAction,
  onDismiss,
}: ModActionBarProps) {
  const [confirming, setConfirming] = useState<"suspend" | "ban" | null>(null);
  const [tickedRemove, setAlsoRemove] = useState(false);
  const check = kind === "check";
  const alsoRemove = check || (kind === "report" && tickedRemove);

  if (confirming) {
    const question =
      (check ? "Remove this and " : "") +
      (confirming === "ban"
        ? `${check ? "ban" : "Ban"} @${username} for good?`
        : `${check ? "suspend" : "Suspend"} @${username} for 14 days?`);
    return (
      <YStack gap={12}>
        <Body role="alert">{question}</Body>
        <Button
          label={`Yes, ${check ? "remove and " : ""}${confirming}`}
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
      {kind === "removed" ? null : (
        <>
          {row("dismiss", check || kind === "risk" ? "Approve" : "Dismiss", false, onDismiss)}
          {row("remove", "Remove", false, () => onAction({ remove: true, strike: null }), true)}
        </>
      )}
      {kind === "report" ? (
        <CheckboxRow
          label="Also remove it when adding a strike"
          checked={tickedRemove}
          disabled={busy}
          onChange={setAlsoRemove}
        />
      ) : null}
      {(kind === "risk" ? [] : STRIKES).map(({ id, label }) =>
        row(
          id,
          check ? WITH_REMOVE[id] : label,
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
