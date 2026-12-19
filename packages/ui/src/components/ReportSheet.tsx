import { type ReactNode, useState } from "react";
import { Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize } from "../tokens";
import { Body } from "./Body";
import { Button } from "./Button";
import { RadioRow } from "./RadioRow";
import { Sheet } from "./Sheet";
import { TextArea } from "./TextArea";

export interface ReportReasonOption {
  id: string;
  label: string;
}

export interface ReportSheetProps {
  /** What is being reported; it ends the title ("Report this review"). */
  what: "review" | "comment" | "list" | "profile" | "idea";
  /** Their display name; the buttons use the first word ("Mute Dana"). */
  authorName: string;
  /** The reasons to pick from (REPORT_REASONS in @screenbuff/db). */
  reasons: ReportReasonOption[];
  /** The 988 / 911 line shown after a "self_harm" report (CRISIS_LINE_COPY in @screenbuff/db). */
  crisisLine: string;
  /** Saves the report. If it throws, the error's message is shown and they can try again. */
  onSend: (reason: string, note: string) => void | Promise<void>;
  onMute: () => void;
  onBlock: () => void;
  onClose: () => void;
  /** The longest note. */
  noteMax?: number;
  open?: boolean;
  /** Shown under the buttons (a link to the community guidelines, or an error). */
  footer?: ReactNode;
}

const NOTE_LABEL = "Anything we should know? (optional)";

/** Report flow: pick a reason, add a note, send. After sending it thanks them, with Mute and Block still on hand. */
export function ReportSheet({
  what,
  authorName,
  reasons,
  crisisLine,
  onSend,
  onMute,
  onBlock,
  onClose,
  noteMax = 500,
  open = true,
  footer,
}: ReportSheetProps) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [sentReason, setSentReason] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = authorName.trim().split(/\s+/)[0] || authorName;

  async function send() {
    if (!reason || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSend(reason, note.trim());
      setSentReason(reason);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Sheet open={open} title={`Report this ${what}`} onClose={onClose}>
      <YStack gap={14} paddingTop={8}>
        {sentReason ? (
          <YStack gap={8}>
            <Text
              role="status"
              color="$text"
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.body}
              lineHeight={textLineHeight(22)}
            >
              Thanks. We'll take a look.
            </Text>
            {sentReason === "self_harm" ? <Body color="$textSoft">{crisisLine}</Body> : null}
          </YStack>
        ) : (
          <>
            <YStack role="radiogroup" aria-label="Reason">
              {reasons.map((r) => (
                <RadioRow
                  key={r.id}
                  label={r.label}
                  checked={reason === r.id}
                  onChange={() => setReason(r.id)}
                />
              ))}
            </YStack>
            {reason ? (
              <TextArea
                label={NOTE_LABEL}
                placeholder={NOTE_LABEL}
                rows={2}
                maxLength={noteMax}
                value={note}
                onChange={setNote}
              />
            ) : null}
            {error ? (
              <Text
                role="alert"
                color="$danger"
                fontFamily={fontFamilies.ui}
                fontSize={fontSize.bodySm}
                lineHeight={textLineHeight(18)}
              >
                {error}
              </Text>
            ) : null}
            <Button
              label="Send report"
              disabled={!reason}
              loading={sending}
              onPress={() => void send()}
            />
          </>
        )}
        <XStack gap={8}>
          <YStack flex={1}>
            <Button label={`Mute ${first}`} variant="secondary" onPress={onMute} />
          </YStack>
          <YStack flex={1}>
            <Button label={`Block ${first}`} variant="secondary" onPress={onBlock} />
          </YStack>
        </XStack>
        {footer}
      </YStack>
    </Sheet>
  );
}
