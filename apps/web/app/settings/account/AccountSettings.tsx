"use client";

import { resetAnalytics, track } from "@screenbuff/analytics";
import {
  accountDeletionErrorCopy,
  cancelAndDeleteAccount,
  type AccountDeletionError,
} from "@screenbuff/db";
import { Body, Button, Heading } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Page } from "../../components/Page";
import { TextLink } from "../../components/TextLink";
import { PrivateAccountSwitch } from "./PrivateAccountSwitch";
import { SupporterSettings } from "./SupporterSettings";

export function AccountSettings({
  isPrivate,
  moderation,
  supporter,
  billingAccount,
  earlyAccess,
  salesOpen,
}: {
  isPrivate: boolean;
  /** Staff only: open moderation cases (null for everyone else). */
  moderation: number | null;
  supporter: boolean;
  /** Has a billing account, so may have a membership even when not a supporter. */
  billingAccount: boolean;
  earlyAccess: boolean;
  /** Whether memberships are on sale. */
  salesOpen: boolean;
}) {
  const router = useRouter();
  const member = supporter || billingAccount;
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<AccountDeletionError | null>(null);

  async function deleteAccount() {
    setDeleting(true);
    setError(null);
    const supabase = createClient();
    // Ends any membership first; if that fails, the account is not deleted.
    const result = await cancelAndDeleteAccount(supabase);
    if ("error" in result) {
      setDeleting(false);
      setError(result.error);
      return;
    }
    track("account_deleted");
    resetAnalytics();
    // The account is gone; clear the session cookies on this device.
    await supabase.auth.signOut({ scope: "local" });
    window.location.assign("/");
  }

  return (
    <Page>
      <Heading>Your account</Heading>
      <PrivateAccountSwitch initial={isPrivate} />
      <SupporterSettings
        supporter={supporter}
        member={member}
        earlyAccess={earlyAccess}
        salesOpen={salesOpen}
      />
      <YStack gap={8}>
        <TextLink href="/settings/profile">Edit profile</TextLink>
        <TextLink href="/settings/hidden-picks">Hidden from picks</TextLink>
        <TextLink href="/welcome/services">My streaming services</TextLink>
        <TextLink href="/settings/requests">Follow requests</TextLink>
        <TextLink href="/settings/notifications">Notifications</TextLink>
        <TextLink href="/settings/safety">Blocking, muting and comments</TextLink>
        <TextLink href="/settings/import">Import your history</TextLink>
        <TextLink href="/settings/export">Download your data</TextLink>
        <TextLink href="/guidelines">Community guidelines</TextLink>
        {moderation !== null ? (
          <TextLink href="/admin">
            {moderation > 0 ? `Moderation (${moderation} open)` : "Moderation"}
          </TextLink>
        ) : null}
      </YStack>
      <Body color="$textSoft">
        Deleting your account removes your profile and everything you&apos;ve logged.
      </Body>
      <Button label="Delete my account" variant="secondary" onPress={() => setConfirming(true)} />
      <Button label="Back to home" variant="ghost" onPress={() => router.push("/home")} />
      {confirming ? (
        <ConfirmDelete
          deleting={deleting}
          error={error && accountDeletionErrorCopy(error, member)}
          member={member}
          onConfirm={() => void deleteAccount()}
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
        />
      ) : null}
    </Page>
  );
}

interface ConfirmDeleteProps {
  deleting: boolean;
  error: string | null;
  member: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDelete({ deleting, error, member, onConfirm, onCancel }: ConfirmDeleteProps) {
  const dialog = useRef<HTMLDivElement>(null);

  // Start on the safe choice, so a stray Enter keeps the account.
  useEffect(() => {
    dialog.current?.querySelectorAll("button")[1]?.focus();
  }, []);

  return (
    <div
      ref={dialog}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-title"
      aria-describedby="delete-body"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !deleting) onCancel();
      }}
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        backgroundColor: "rgba(0, 0, 0, 0.6)",
      }}
    >
      <YStack
        width="100%"
        maxWidth={400}
        gap={16}
        padding={24}
        borderRadius={16}
        backgroundColor="$surface2"
      >
        <Heading id="delete-title" fontSize={22}>
          Delete your account?
        </Heading>
        <Body id="delete-body">
          This deletes your account and everything in it. You can&apos;t undo this.
          {member
            ? " Your membership is cancelled first, right away, so you won't be charged again."
            : null}
        </Body>
        {error ? (
          <Body role="alert" color="$danger">
            {error}
          </Body>
        ) : null}
        <Button label="Yes, delete my account" loading={deleting} onPress={onConfirm} />
        <Button
          label="Keep my account"
          variant="secondary"
          disabled={deleting}
          onPress={onCancel}
        />
      </YStack>
    </div>
  );
}
