import {
  answerFollowRequest,
  followRequestProblem,
  listFollowRequests,
  type Loaded,
  type UserRow as Person,
} from "@screenbuff/db";
import { Button, EmptyState, Heading, UserRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

async function loadRequests(): Promise<Loaded<Person[]>> {
  return { status: "ok", data: await listFollowRequests(supabase()) };
}

/** People asking to follow your private account, each with Approve and Decline. */
export default function FollowRequests() {
  const { loaded, retry } = useLoaded(loadRequests);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Follow requests</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? <Requests initial={loaded.data} /> : null}
    </Scroller>
  );
}

function Requests({ initial }: { initial: Person[] }) {
  const router = useRouter();
  const [people, setPeople] = useState(initial);
  // Which button is working: "approve:dana" or "decline:dana".
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setPeople(initial), [initial]);

  async function answer(username: string, accept: boolean) {
    setBusy(`${accept ? "approve" : "decline"}:${username}`);
    setError(null);
    const drop = () => setPeople((current) => current.filter((p) => p.username !== username));
    try {
      await answerFollowRequest(supabase(), username, accept);
      drop();
    } catch (e) {
      const problem = followRequestProblem(e, username);
      if (problem.gone) drop();
      setError(problem.copy);
    } finally {
      setBusy(null);
    }
  }

  return (
    <YStack gap={16}>
      <ErrorText>{error}</ErrorText>
      {people.length === 0 ? <EmptyState title="No requests right now." /> : null}
      {people.map((p) => {
        const name = p.username ?? "";
        return (
          <YStack key={p.id} gap={4}>
            <UserRow
              username={name}
              displayName={p.display_name}
              avatarUrl={p.avatar_url}
              href={`/u/${name}`}
              onPress={() => router.push(`/u/${name}`)}
            />
            {/* Under the name, which would be cut short beside two buttons on a phone. */}
            <XStack gap={8}>
              <Button
                label="Approve"
                accessibilityLabel={`Approve @${name}`}
                disabled={busy !== null}
                loading={busy === `approve:${name}`}
                onPress={() => void answer(name, true)}
              />
              <Button
                label="Decline"
                accessibilityLabel={`Decline @${name}`}
                variant="secondary"
                disabled={busy !== null}
                loading={busy === `decline:${name}`}
                onPress={() => void answer(name, false)}
              />
            </XStack>
          </YStack>
        );
      })}
    </YStack>
  );
}
