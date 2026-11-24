import { claimUsername, UsernameError, usernameErrorCopy, validateUsername } from "@screenbuff/db";
import { Body, Button, Heading, TextField } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Page } from "../../components/Page";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";

const saveFailed = "We couldn't save that just now. Try again in a moment.";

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
        claimError instanceof UsernameError ? usernameErrorCopy(claimError.reason) : saveFailed,
      );
      return;
    }
    // Load the new username first, so the gate lets us into Home.
    await refreshProfile();
    router.replace("/home");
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
