import { track } from "@screenbuff/analytics";
import {
  blockUser,
  CRISIS_LINE_COPY,
  getMutedWords,
  muteUser,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  reportContent,
  reportErrorCopy,
  type ReportReason,
  type ReportTarget,
} from "@screenbuff/db";
import { Body, ReportSheet, TextLink } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

/**
 * The signed-in person's muted words, for hiding matching reviews and comments on this phone.
 * Empty until they load (and always empty when signed out).
 */
export function useMutedWords(signedIn: boolean): string[] {
  const [words, setWords] = useState<string[]>([]);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    getMutedWords(supabase())
      .then((loaded) => {
        if (live) setWords(loaded);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [signedIn]);
  return words;
}

/** What is being reported, and who wrote it (for the Mute and Block buttons). */
export type ReportSubject = {
  target: ReportTarget;
  /** Their display name, or @username. */
  authorName: string;
  authorUsername: string | null;
};

/**
 * The report sheet, wired up: sends the report, and can mute or block the author right there.
 * `onChanged` runs after a mute or block, so the screen behind loads again without them.
 */
export function ReportFlow({
  subject,
  onClose,
  onChanged,
}: {
  subject: ReportSubject;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function person(action: "mute" | "block") {
    if (!subject.authorUsername) return;
    setError(null);
    try {
      const client = supabase();
      if (action === "mute") await muteUser(client, subject.authorUsername);
      else await blockUser(client, subject.authorUsername);
    } catch {
      setError("That didn't work. Try again.");
      return;
    }
    track(action === "mute" ? "user_muted" : "user_blocked");
    onClose();
    onChanged?.();
  }

  return (
    <ReportSheet
      what={subject.target.kind}
      authorName={subject.authorName}
      reasons={REPORT_REASONS}
      crisisLine={CRISIS_LINE_COPY}
      noteMax={REPORT_NOTE_MAX}
      onSend={async (reason, note) => {
        try {
          await reportContent(supabase(), subject.target, reason as ReportReason, note || null);
        } catch (e) {
          throw new Error(reportErrorCopy(e), { cause: e });
        }
        track("report_sent", { reason, target_kind: subject.target.kind });
      }}
      onMute={() => void person("mute")}
      onBlock={() => void person("block")}
      onClose={onClose}
      footer={
        error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : (
          <TextLink
            href="/guidelines"
            color="$textMuted"
            onPress={() => {
              onClose();
              router.push("/guidelines");
            }}
          >
            Community guidelines
          </TextLink>
        )
      }
    />
  );
}
