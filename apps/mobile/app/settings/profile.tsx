import { track } from "@screenbuff/analytics";
import {
  changedProfileDetails,
  changeUsername,
  cleanProfileDetails,
  getMyProfile,
  heldFormNotes,
  heldFormText,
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
  withMyHeldProfile,
  type Loaded,
  type MyProfile,
} from "@screenbuff/db";
import { Body, Button, CountedTextArea, Heading, HeldNote, TextField } from "@screenbuff/ui";
import { useState } from "react";
import { YStack } from "tamagui";
import { ErrorText } from "../../components/ErrorText";
import { Loading, Unavailable } from "../../components/LoadStates";
import { Scroller } from "../../components/Scroller";
import { TopBar } from "../../components/TopBar";
import { supabase } from "../../lib/supabase";
import { useLoaded } from "../../lib/useLoaded";

const BIO_MAX = 300;

/** Fails when a name or bio that is being checked can't be read: a form that opened blank would erase it. */
async function loadMe(): Promise<Loaded<MyProfile>> {
  const client = supabase();
  const profile = await getMyProfile(client);
  // "unavailable", so a refresh that finds no sign-in leaves an open form as it is.
  if (!profile) return { status: "unavailable" };
  return { status: "ok", data: await withMyHeldProfile(client, profile) };
}

/** Edit profile: display name, bio and username (once every 30 days). Same rules as the website. */
export default function EditProfile() {
  const { loaded, retry } = useLoaded(loadMe);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Edit profile</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded && loaded.status !== "ok" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? <ProfileForm profile={loaded.data} /> : null}
    </Scroller>
  );
}

type Saved = { displayName: string; bio: string; username: string; changedAt: string | null };
type Errors = { displayName?: string; bio?: string; username?: string; form?: string };

function ProfileForm({ profile }: { profile: MyProfile }) {
  // The form stays with what it opened with, whatever loads again behind it.
  const [held, setHeld] = useState(profile.held);
  const [saved, setSaved] = useState<Saved>({
    displayName: heldFormText(profile.display_name, profile.held.displayName),
    bio: heldFormText(profile.bio, profile.held.bio),
    username: profile.username ?? "",
    changedAt: profile.username_changed_at,
  });
  const [displayName, setDisplayName] = useState(saved.displayName);
  const [bio, setBio] = useState(saved.bio);
  const [username, setUsername] = useState(saved.username);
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
    const wanted = username.trim().toLowerCase();
    const usernameChanged = wanted !== saved.username;
    let usernameValue = saved.username;
    if (usernameChanged) {
      const check = validateUsername(wanted);
      if (!check.ok) {
        setErrors({ username: usernameErrorCopy(check.reason) });
        return;
      }
      usernameValue = check.value;
    }
    const changed = changedProfileDetails(details.value, saved);

    setBusy(true);
    setErrors({});
    const client = supabase();
    let nextSaved = saved;
    try {
      if (Object.keys(changed).length > 0) {
        await updateProfileDetails(client, changed);
        // What was said about the old words doesn't go for the new ones.
        setHeld({
          displayName: "display_name" in changed ? null : held.displayName,
          bio: "bio" in changed ? null : held.bio,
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
        const updated = await changeUsername(client, usernameValue);
        nextSaved = {
          ...nextSaved,
          username: updated.username ?? usernameValue,
          changedAt: updated.username_changed_at,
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
  }

  return (
    <YStack gap={24}>
      <TextField
        label="Name"
        value={displayName}
        onChangeText={setDisplayName}
        error={errors.displayName}
        autoComplete="name"
        testID="edit-profile-name"
      />
      {displayName === saved.displayName ? (
        <HeldNote notes={heldFormNotes(held.displayName)} />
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
          testID="edit-profile-bio"
        />
        {bio === saved.bio ? <HeldNote notes={heldFormNotes(held.bio)} /> : null}
        <ErrorText>{errors.bio}</ErrorText>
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
          testID="edit-profile-username"
        />
        <Body color="$textMuted" fontSize={13}>
          {usernameHint}
        </Body>
      </YStack>
      <Body color="$textMuted" fontSize={13}>
        Profile pictures are coming soon.
      </Body>
      <ErrorText>{errors.form}</ErrorText>
      {done ? <Body role="status">Saved.</Body> : null}
      <Button label="Save" loading={busy} onPress={() => void save()} />
    </YStack>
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
