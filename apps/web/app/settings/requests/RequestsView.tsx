"use client";

import { answerFollowRequest, FollowError, type UserRow as Person } from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, UserRow } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Content } from "../../components/Content";
import { TextLink } from "../../components/TextLink";

/** /settings/requests: people asking to follow your private account, each with Approve and Decline. */
export function RequestsView({ initial }: { initial: Person[] }) {
  const [people, setPeople] = useState(initial);
  // Which button is working: "approve:dana" or "decline:dana".
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(username: string, accept: boolean) {
    setBusy(`${accept ? "approve" : "decline"}:${username}`);
    setError(null);
    const drop = () => setPeople((current) => current.filter((p) => p.username !== username));
    try {
      await answerFollowRequest(createClient(), username, accept);
      drop();
    } catch (e) {
      if (e instanceof FollowError && e.reason === "request_not_found") {
        // Taken back, or answered on another device: nothing left to answer.
        drop();
        setError("That request is no longer pending.");
      } else {
        setError(`We couldn't answer @${username} just now. Try again.`);
      }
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
