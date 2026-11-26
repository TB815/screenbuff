"use client";

import { track } from "@screenbuff/analytics";
import {
  claimUsername,
  SAVE_FAILED_COPY,
  UsernameError,
  usernameErrorCopy,
  validateUsername,
} from "@screenbuff/db";
import { Body, Button, Heading, TextField } from "@screenbuff/ui";
import { useState } from "react";
import { createClient } from "../../../lib/supabase/browser";
import { Page } from "../../components/Page";

export function UsernameForm() {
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
      await claimUsername(createClient(), check.value);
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
    window.location.assign("/welcome/favorites");
  }

  return (
    <Page>
      <Heading>Pick your username</Heading>
      <Body color="$textSoft">
        It&apos;s how people find you: 3 to 20 letters, numbers or underscores.
      </Body>
      <div
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target instanceof HTMLInputElement) void save();
        }}
      >
        <TextField
          label="Username"
          value={username}
          onChangeText={setUsername}
          error={error}
          autoComplete="username"
        />
      </div>
      <Button label="Save username" loading={busy} onPress={() => void save()} />
    </Page>
  );
}
