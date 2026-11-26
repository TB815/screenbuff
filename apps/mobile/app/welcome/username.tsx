import {
  claimUsername,
  SAVE_FAILED_COPY,
  UsernameError,
  usernameErrorCopy,
  validateUsername,
} from "@screenbuff/db";
import { track } from "@screenbuff/analytics";
import { Body, Button, Heading, TextField } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Page } from "../../components/Page";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

export default function PickUsername() {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function save() {
    const check = validateUsername(username.trim());
    if (!check.ok) {
      setError(usernameErrorCopy(check.reason));
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await claimUsername(supabase(), check.value);
    } catch (claimError) {
      setBusy(false);
      setError(
        claimError instanceof UsernameError
          ? usernameErrorCopy(claimError.reason)
          : SAVE_FAILED_COPY,
      );
      return;
    }
    // A first username is claimed once per account, so that is what counts as signing up
    // (a code check alone can not tell a new person from a returning one).
    track("signed_up");
    track("username_claimed");
    // Load the new username first, so the gate lets us on to setup (favorites, then services).
    await refreshProfile();
    router.replace("/welcome/favorites");
  }

  return (
    <Page>
      <Heading>Pick your username</Heading>
      <Body color="$textSoft">
        It&apos;s how people find you: 3 to 20 letters, numbers or underscores.
      </Body>
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        error={error}
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect={false}
        testID="username"
      />
      <Button label="Save username" loading={busy} onPress={() => void save()} />
    </Page>
  );
}
