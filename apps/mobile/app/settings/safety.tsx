import { track } from "@screenbuff/analytics";
import {
  addMutedWord,
  getCommentPermission,
  getMutedWords,
  listBlocked,
  listMuted,
  MUTED_WORD_MAX,
  removeMutedWord,
  safetyErrorCopy,
  setCommentPermission,
  unblockUser,
  unmuteUser,
  type BlockedPerson,
  type CommentPermission,
  type Loaded,
} from "@screenbuff/db";
import { Body, Button, Heading, RadioRow, TextField } from "@screenbuff/ui";
import { useState } from "react";
import { XStack, YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

type SafetyData = {
  blocked: BlockedPerson[];
  muted: BlockedPerson[];
  words: string[];
  permission: CommentPermission;
};

async function loadSafety(): Promise<Loaded<SafetyData>> {
  const client = supabase();
  const [blocked, muted, words, permission] = await Promise.all([
    listBlocked(client),
    listMuted(client),
    getMutedWords(client),
    getCommentPermission(client),
  ]);
  return { status: "ok", data: { blocked, muted, words, permission } };
}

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
      <Heading fontSize={20}>{title}</Heading>
      {people.length === 0 ? <Body color="$textMuted">{empty}</Body> : null}
      {people.map((p) => (
        <YStack key={p.username} gap={4}>
          <Body fontWeight="600">
            {p.displayName ? `${p.displayName} (@${p.username})` : `@${p.username}`}
          </Body>
          <XStack>
            <Button
              label={action}
              accessibilityLabel={`${action} @${p.username}`}
              variant="secondary"
              onPress={() => onAction(p.username ?? "")}
            />
          </XStack>
        </YStack>
      ))}
    </YStack>
  );
}

/** Settings > Blocking, muting and comments: who can comment, muted words, muted and blocked people. */
export default function SafetySettings() {
  const { loaded, retry } = useLoaded(loadSafety);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Blocking, muting and comments</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? <SafetyBody initial={loaded.data} /> : null}
    </Scroller>
  );
}

function SafetyBody({ initial }: { initial: SafetyData }) {
  const [blocked, setBlocked] = useState(initial.blocked);
  const [muted, setMuted] = useState(initial.muted);
  const [words, setWords] = useState(initial.words);
  const [permission, setPermission] = useState(initial.permission);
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
      await unblockUser(supabase(), username);
      setBlocked((c) => c.filter((p) => p.username !== username));
    });
  const unmute = (username: string) =>
    run(async () => {
      await unmuteUser(supabase(), username);
      setMuted((c) => c.filter((p) => p.username !== username));
    });

  async function addWord() {
    const value = phrase.trim();
    if (!value || adding) return;
    setAdding(true);
    await run(async () => {
      await addMutedWord(supabase(), value);
      track("muted_word_added");
      setWords((c) => (c.some((w) => w.toLowerCase() === value.toLowerCase()) ? c : [...c, value]));
      setPhrase("");
    });
    setAdding(false);
  }

  const removeWord = (word: string) =>
    run(async () => {
      await removeMutedWord(supabase(), word);
      setWords((c) => c.filter((w) => w !== word));
    });

  const choose = (next: CommentPermission) =>
    run(async () => {
      const before = permission;
      setPermission(next);
      try {
        await setCommentPermission(supabase(), next);
      } catch (e) {
        setPermission(before);
        throw e;
      }
    });

  return (
    <YStack gap={32}>
      <YStack gap={8} role="radiogroup" aria-label="Who can comment">
        <Heading fontSize={20}>Who can comment</Heading>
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
        <Heading fontSize={20}>Muted words</Heading>
        <Body color="$textSoft">
          Reviews and comments that mention these are hidden behind &quot;Show&quot;. Only you can
          see this list.
        </Body>
        <TextField
          label="Word or phrase"
          value={phrase}
          onChangeText={(v) => setPhrase(v.slice(0, MUTED_WORD_MAX))}
          autoCapitalize="none"
          autoCorrect={false}
          testID="muted-word"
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
              <Button
                label="Remove"
                accessibilityLabel={`Remove ${w}`}
                variant="ghost"
                onPress={() => void removeWord(w)}
              />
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
      <ErrorText>{error}</ErrorText>
    </YStack>
  );
}
