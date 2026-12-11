"use client";

import { track } from "@screenbuff/analytics";
import {
  addMutedWord,
  MUTED_WORD_MAX,
  removeMutedWord,
  safetyErrorCopy,
  setCommentPermission,
  unblockUser,
  unmuteUser,
  type BlockedPerson,
  type CommentPermission,
} from "@screenbuff/db";
import { Body, Button, Heading, RadioRow, TextField } from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

const failed = "We couldn't save that just now. Try again.";

function People({
  title,
  empty,
  people,
  action,
  onAction,
}: {
  title: string;
  empty: string;
  people: BlockedPerson[];
  action: string;
  onAction: (username: string) => void;
}) {
  return (
    <YStack gap={8} role="group" aria-label={title}>
      <Heading render="h2" fontSize={20}>
        {title}
      </Heading>
      {people.length === 0 ? <Body color="$textMuted">{empty}</Body> : null}
      {people.map((p) => (
        <XStack key={p.username} alignItems="center" gap={12}>
          <Body flex={1} fontWeight="600">
            {p.displayName ? `${p.displayName} (@${p.username})` : `@${p.username}`}
          </Body>
          <Button
            label={`${action} @${p.username}`}
            variant="secondary"
            onPress={() => onAction(p.username ?? "")}
          />
        </XStack>
      ))}
    </YStack>
  );
}

/** /settings/safety: blocked and muted people, muted words, and who can comment. */
export function SafetySettingsView({
  blocked: initialBlocked,
  muted: initialMuted,
  words: initialWords,
  permission: initialPermission,
}: {
  blocked: BlockedPerson[];
  muted: BlockedPerson[];
  words: string[];
  permission: CommentPermission;
}) {
  const [blocked, setBlocked] = useState(initialBlocked);
  const [muted, setMuted] = useState(initialMuted);
  const [words, setWords] = useState(initialWords);
  const [permission, setPermission] = useState(initialPermission);
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  async function run(job: () => Promise<void>) {
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(safetyErrorCopy(e, { fallback: failed }));
    }
  }

  const unblock = (username: string) =>
    run(async () => {
      await unblockUser(createClient(), username);
      setBlocked((c) => c.filter((p) => p.username !== username));
    });
  const unmute = (username: string) =>
    run(async () => {
      await unmuteUser(createClient(), username);
      setMuted((c) => c.filter((p) => p.username !== username));
    });

  async function addWord() {
    const value = phrase.trim();
    if (!value || adding) return;
    setAdding(true);
    await run(async () => {
      await addMutedWord(createClient(), value);
      track("muted_word_added");
      setWords((c) => (c.some((w) => w.toLowerCase() === value.toLowerCase()) ? c : [...c, value]));
      setPhrase("");
    });
    setAdding(false);
  }

  const removeWord = (word: string) =>
    run(async () => {
      await removeMutedWord(createClient(), word);
      setWords((c) => c.filter((w) => w !== word));
    });

  const choose = (next: CommentPermission) =>
    run(async () => {
      const before = permission;
      setPermission(next);
      try {
        await setCommentPermission(createClient(), next);
      } catch (e) {
        setPermission(before);
        throw e;
      }
    });

  return (
    <Content>
      <YStack gap={32} maxWidth={560}>
        <YStack gap={6}>
          <TextLink href="/settings/account" color="$textMuted">
            Your account
          </TextLink>
          <Heading render="h1" fontSize={32}>
            Blocking, muting and comments
          </Heading>
        </YStack>

        <YStack gap={8} role="radiogroup" aria-label="Who can comment">
          <Heading render="h2" fontSize={20}>
            Who can comment
          </Heading>
          <RadioRow
            label="Everyone"
            description="Anyone who can see your reviews and lists."
            checked={permission === "everyone"}
            onChange={() => void choose("everyone")}
          />
          <RadioRow
            label="People I follow"
            description="Only people you follow. You can always comment on your own things."
            checked={permission === "following"}
            onChange={() => void choose("following")}
          />
        </YStack>

        <YStack gap={12}>
          <Heading render="h2" fontSize={20}>
            Muted words
          </Heading>
          <Body color="$textSoft">
            Reviews and comments that mention these are hidden behind &quot;Show&quot;. Only you can
            see this list.
          </Body>
          <TextField
            label="Word or phrase"
            value={phrase}
            onChangeText={(v) => setPhrase(v.slice(0, MUTED_WORD_MAX))}
          />
          <XStack>
            <Button
              label="Mute word"
              variant="secondary"
              loading={adding}
              disabled={!phrase.trim()}
              onPress={() => void addWord()}
            />
          </XStack>
          <YStack role="list" aria-label="Your muted words">
            {words.map((w) => (
              <XStack key={w} role="listitem" alignItems="center" gap={12}>
                <Body flex={1}>{w}</Body>
                <Button label={`Remove ${w}`} variant="ghost" onPress={() => void removeWord(w)} />
              </XStack>
            ))}
          </YStack>
        </YStack>

        <People
          title="Muted accounts"
          empty="You haven't muted anyone."
          people={muted}
          action="Unmute"
          onAction={(u) => void unmute(u)}
        />
        <People
          title="Blocked accounts"
          empty="You haven't blocked anyone."
          people={blocked}
          action="Unblock"
          onAction={(u) => void unblock(u)}
        />

        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
      </YStack>
    </Content>
  );
}
