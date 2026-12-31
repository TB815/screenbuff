import {
  accountDeletionErrorCopy,
  deleteAccountWarning,
  getOpenCount,
  isStaff,
  type AccountDeletionError,
} from "@screenbuff/db";
import { Body, Button, Heading, TmdbAttribution } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal } from "react-native";
import { YStack } from "tamagui";
import { LegalLinks } from "../../components/LegalLinks";
import { Page } from "../../components/Page";
import { PrivateAccountSwitch } from "../../components/PrivateAccountSwitch";
import { SupporterSection } from "../../components/SupporterSection";
import { deleteAccount, loadMembership } from "../../lib/membership";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

const loadMine = () => loadMembership(supabase());

export default function AccountSettings() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<AccountDeletionError | null>(null);
  // Not loaded (or it failed): the Supporter section stays out. Deleting still cancels first.
  const { loaded } = useLoaded(loadMine);
  const membership = loaded?.status === "ok" ? loaded.data : null;
  const member = membership?.member ?? false;
  // Staff only: open moderation cases (null for everyone else, who never see the row).
  const [moderation, setModeration] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    const client = supabase();
    isStaff(client)
      .then((staff) => (staff ? getOpenCount(client) : null))
      .then((count) => {
        if (live) setModeration(count);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  async function confirmDelete() {
    setDeleting(true);
    setError(null);
    // Ends any membership first; if that fails, the account is not deleted. When it works the gate
    // goes to sign-in, so the button stays busy until this screen is gone.
    const stopped = await deleteAccount(supabase());
    if (!stopped) return;
    setDeleting(false);
    setError(stopped);
  }

  function cancel() {
    if (deleting) return;
    setConfirming(false);
    setError(null);
  }

  return (
    <Page>
      <Heading>Your account</Heading>
      <PrivateAccountSwitch />
      {membership ? <SupporterSection membership={membership} /> : null}
      <YStack gap={8}>
        <Button
          label="Edit profile"
          variant="secondary"
          onPress={() => router.push("/settings/profile")}
        />
        <Button
          label="Hidden from picks"
          variant="secondary"
          onPress={() => router.push("/settings/hidden-picks")}
        />
        <Button
          label="My streaming services"
          variant="secondary"
          onPress={() => router.push("/welcome/services")}
        />
        <Button
          label="Follow requests"
          variant="secondary"
          onPress={() => router.push("/settings/requests")}
        />
        <Button
          label="Notifications"
          variant="secondary"
          onPress={() => router.push("/settings/notifications")}
        />
        <Button
          label="Blocking, muting and comments"
          variant="secondary"
          onPress={() => router.push("/settings/safety")}
        />
        <Button
          label="Import your history"
          variant="secondary"
          onPress={() => router.push("/settings/import")}
        />
        <Button
          label="Download my data"
          variant="secondary"
          onPress={() => router.push("/settings/export")}
        />
        <Button label="Ideas" variant="secondary" onPress={() => router.push("/ideas")} />
        <Button
          label="Community guidelines"
          variant="secondary"
          onPress={() => router.push("/guidelines")}
        />
        {moderation !== null ? (
          <Button
            label={moderation > 0 ? `Moderation (${moderation} open)` : "Moderation"}
            variant="secondary"
            onPress={() => router.push("/admin")}
          />
        ) : null}
      </YStack>
      <Body color="$textSoft">
        Deleting your account removes your profile and everything you&apos;ve logged.
      </Body>
      <Button label="Delete my account" variant="secondary" onPress={() => setConfirming(true)} />
      {/* TMDB's terms ask for its attribution wherever its data is shown; the web puts it in
          every page's footer, the app here. */}
      <YStack role="region" aria-label="About" gap={12} paddingTop={12}>
        <Heading fontSize={20}>About</Heading>
        <LegalLinks />
        <TmdbAttribution />
      </YStack>
      <Button
        label="Back"
        variant="ghost"
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/home"))}
      />
      {/* Android's back button closes the question and keeps the account. */}
      <Modal visible={confirming} transparent animationType="fade" onRequestClose={cancel}>
        <YStack
          flex={1}
          alignItems="center"
          justifyContent="center"
          padding={16}
          backgroundColor="$scrim"
        >
          <YStack
            role="alertdialog"
            aria-modal
            aria-label="Delete your account?"
            width="100%"
            maxWidth={400}
            gap={16}
            padding={24}
            borderRadius={16}
            backgroundColor="$surface2"
          >
            <Heading fontSize={22}>Delete your account?</Heading>
            <Body>{deleteAccountWarning(member)}</Body>
            {error ? (
              <Body role="alert" color="$danger">
                {accountDeletionErrorCopy(error, member)}
              </Body>
            ) : null}
            <Button
              label="Yes, delete my account"
              loading={deleting}
              onPress={() => void confirmDelete()}
            />
            <Button
              label="Keep my account"
              variant="secondary"
              disabled={deleting}
              onPress={cancel}
            />
          </YStack>
        </YStack>
      </Modal>
    </Page>
  );
}
