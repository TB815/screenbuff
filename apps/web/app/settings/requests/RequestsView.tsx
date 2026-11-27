"use client";

import { answerFollowRequest, type UserRow as Person } from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, UserRow } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

/** /settings/requests: people asking to follow your private account, each with Approve and Decline. */
export function RequestsView({ initial }: { initial: Person[] }) {
  const [people, setPeople] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(username: string, accept: boolean) {
    setBusy(username);
    setError(null);
    try {
      await answerFollowRequest(createClient(), username, accept);
      setPeople((current) => current.filter((p) => p.username !== username));
    } catch {
      setError(`We couldn't answer @${username} just now. Try again.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <YStack gap={6}>
          <TextLink href="/settings/account" color="$textMuted">
            Your account
          </TextLink>
          <Heading render="h1" fontSize={32}>
            Follow requests
          </Heading>
        </YStack>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        {people.length === 0 ? (
          <EmptyState title="No requests right now." />
        ) : (
          <YStack>
            {people.map((p) => {
              const name = p.username ?? "";
              return (
                <UserRow
                  key={p.id}
                  username={name}
                  displayName={p.display_name}
                  avatarUrl={p.avatar_url}
                  href={`/u/${encodeURIComponent(name)}`}
                  trailing={
                    <>
                      <Button
                        label="Approve"
                        disabled={busy !== null}
                        loading={busy === name}
                        onPress={() => void answer(name, true)}
                      />
                      <Button
                        label="Decline"
                        variant="secondary"
                        disabled={busy !== null}
                        onPress={() => void answer(name, false)}
                      />
                    </>
                  }
                />
              );
            })}
          </YStack>
        )}
      </YStack>
    </Content>
  );
}
