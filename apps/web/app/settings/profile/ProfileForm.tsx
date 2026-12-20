"use client";

import { track } from "@screenbuff/analytics";
import {
  changeUsername,
  cleanProfileDetails,
  heldFormNotes,
  type MyProfile,
  SafetyError,
  safetyErrorCopy,
  SAVE_FAILED_COPY,
  updateProfileDetails,
  UsernameError,
  usernameCooldownErrorCopy,
  usernameErrorCopy,
  usernameLockedCopy,
  usernameNextChangeAt,
  validateUsername,
} from "@screenbuff/db";
import { Body, Button, CountedTextArea, Heading, HeldNote, TextField } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../../lib/supabase/browser";
import { Page } from "../../components/Page";
import { TextLink } from "../../components/TextLink";

const BIO_MAX = 300;

type Props = {
  displayName: string;
  bio: string;
  /** Whether the name and bio the form opens with are hidden from others. */
  held: MyProfile["held"];
  username: string;
  usernameChangedAt: string | null;
};

type Errors = { displayName?: string; bio?: string; username?: string; form?: string };

/** Edit profile: display name, bio and username (once every 30 days). */
export function ProfileForm(props: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState({
    displayName: props.displayName,
    bio: props.bio,
    username: props.username,
    changedAt: props.usernameChangedAt,
  });
  const [displayName, setDisplayName] = useState(props.displayName);
  const [bio, setBio] = useState(props.bio);
  const [username, setUsername] = useState(props.username);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const next = usernameNextChangeAt(saved.changedAt);
  const usernameHint = next ? usernameLockedCopy(next) : "You can change it once every 30 days.";

  async function save() {
    setDone(false);
    const details = cleanProfileDetails({ displayName, bio });
    if (!details.ok) {
      setErrors({ [details.field]: details.message });
      return;
    }
    const wantedUsername = username.trim().toLowerCase();
    const usernameChanged = wantedUsername !== saved.username;
    let usernameValue = saved.username;
    if (usernameChanged) {
      const check = validateUsername(wantedUsername);
      if (!check.ok) {
        setErrors({ username: usernameErrorCopy(check.reason) });
        return;
      }
      usernameValue = check.value;
    }
    const nameChanged = (details.value.display_name ?? "") !== saved.displayName.trim();
    const bioChanged = (details.value.bio ?? "") !== saved.bio.trim();

    setBusy(true);
    setErrors({});
    const supabase = createClient();
    let nextSaved = saved;
    try {
      if (nameChanged || bioChanged) {
        // Only what changed, so words that are waiting to be checked keep their place.
        await updateProfileDetails(supabase, {
          ...(nameChanged ? { display_name: details.value.display_name } : {}),
          ...(bioChanged ? { bio: details.value.bio } : {}),
        });
        nextSaved = {
          ...nextSaved,
          displayName: details.value.display_name ?? "",
          bio: details.value.bio ?? "",
        };
        track("profile_edited");
      }
    } catch (error) {
      setBusy(false);
      setErrors({ form: safetyErrorCopy(error, { fallback: SAVE_FAILED_COPY }) });
      return;
    }
    if (usernameChanged) {
      try {
        const profile = await changeUsername(supabase, usernameValue);
        nextSaved = {
          ...nextSaved,
          username: profile.username ?? usernameValue,
          changedAt: profile.username_changed_at,
        };
        track("username_changed");
      } catch (error) {
        setSaved(nextSaved);
        setBusy(false);
        setErrors({ username: usernameFailureCopy(error, saved.changedAt) });
        return;
      }
    }
    setSaved(nextSaved);
    setDisplayName(nextSaved.displayName);
    setBio(nextSaved.bio);
    setUsername(nextSaved.username);
    setBusy(false);
    setDone(true);
    router.refresh();
  }

  return (
    <Page>
      <Heading>Edit profile</Heading>
      <YStack gap={24}>
        <TextField
          label="Name"
          value={displayName}
          onChangeText={setDisplayName}
          error={errors.displayName}
          autoComplete="name"
        />
        {displayName === props.displayName ? (
          <HeldNote lines={heldFormNotes(props.held.displayName)} />
        ) : null}
        <YStack gap={6}>
          <Body color="$textSoft" fontSize={14} fontWeight="500">
            Bio
          </Body>
          <CountedTextArea
            label="Bio"
            value={bio}
            onChange={setBio}
            rows={4}
            maxLength={BIO_MAX}
            limitCopy="Bios can be up to 300 characters."
          />
          {bio === props.bio ? <HeldNote lines={heldFormNotes(props.held.bio)} /> : null}
          {errors.bio ? (
            <Body role="alert" color="$danger">
              {errors.bio}
            </Body>
          ) : null}
        </YStack>
        <YStack gap={6}>
          <TextField
            label="Username"
            value={username}
            onChangeText={setUsername}
            error={errors.username}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Body color="$textMuted" fontSize={13}>
            {usernameHint}
          </Body>
        </YStack>
        <Body color="$textMuted" fontSize={13}>
          Profile pictures are coming soon.
        </Body>
        {errors.form ? (
          <Body role="alert" color="$danger">
            {errors.form}
          </Body>
        ) : null}
        {done ? <Body role="status">Saved.</Body> : null}
        <Button label="Save" loading={busy} onPress={() => void save()} />
        <TextLink href={`/u/${saved.username}`}>View your profile</TextLink>
      </YStack>
    </Page>
  );
}

function usernameFailureCopy(error: unknown, changedAt: string | null): string {
  if (error instanceof UsernameError) {
    if (error.reason === "cooldown") {
      const next = usernameNextChangeAt(changedAt);
      return next ? usernameCooldownErrorCopy(next) : usernameErrorCopy("cooldown");
    }
    return usernameErrorCopy(error.reason);
  }
  if (error instanceof SafetyError) return safetyErrorCopy(error, { fallback: SAVE_FAILED_COPY });
  return SAVE_FAILED_COPY;
}
