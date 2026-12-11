import { identify, track } from "@screenbuff/analytics";
import { SUPPORT_EMAIL } from "@screenbuff/config";
import { isBannedAuthError } from "@screenbuff/db";
import { Body, Button, Heading, TextField, Wordmark } from "@screenbuff/ui";
import { useState } from "react";
import { Page } from "../components/Page";
import { publicEnv } from "../lib/env";
import { supabase } from "../lib/supabase";

// Same words as the web sign-in screen.
const copy = {
  badEmail: "Enter your email address, like name@example.com.",
  sendFailed: "We couldn't send a code just now. Check the address, wait a moment and try again.",
  badCode: "Enter the 6-digit code from your email.",
  wrongCode: "That code didn't work. Check your email or send a new one.",
  // Signed out, nobody can read their own standing, so there is no end date to show.
  suspended: `This account is suspended. If you think we got this wrong, email ${SUPPORT_EMAIL}.`,
  resent: "We sent a new code. It works for 10 minutes.",
  // Shown if Google or Apple is switched on before it works inside the app.
  oauthNotReady: "That sign-in isn't ready in the app yet. Use your email for now.",
};

export default function SignIn() {
  const env = publicEnv();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function sendCode(resend = false) {
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError(copy.badEmail);
      return;
    }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    const { error: sendError } = await supabase().auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (sendError) {
      setError(isBannedAuthError(sendError) ? copy.suspended : copy.sendFailed);
      return;
    }
    setCode("");
    setStep("code");
    if (resend) setNotice(copy.resent);
  }

  async function verifyCode() {
    const token = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(token)) {
      setError(copy.badCode);
      return;
    }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    const { data, error: verifyError } = await supabase().auth.verifyOtp({
      email: email.trim(),
      token,
      type: "email",
    });
    if (verifyError) {
      setBusy(false);
      setError(isBannedAuthError(verifyError) ? copy.suspended : copy.wrongCode);
      return;
    }
    if (data.user) identify(data.user.id);
    track("signed_in", { method: "email_code" });
    // On success there's nothing to do here: the gate in _layout.tsx sees the new session and
    // moves on to Home, or to "Pick your username" first for someone new.
  }

  return (
    <Page>
      <Wordmark />
      {step === "email" ? (
        <>
          <Heading>Sign in or sign up</Heading>
          <Body color="$textSoft">We&apos;ll email you a 6-digit code. No password needed.</Body>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            error={error}
            keyboardType="email-address"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            testID="email"
          />
          <Button label="Send me a code" loading={busy} onPress={() => void sendCode()} />
          {env.AUTH_GOOGLE_ENABLED ? (
            <Button
              label="Continue with Google"
              variant="secondary"
              onPress={() => setError(copy.oauthNotReady)}
            />
          ) : null}
          {env.AUTH_APPLE_ENABLED ? (
            <Button
              label="Continue with Apple"
              variant="secondary"
              onPress={() => setError(copy.oauthNotReady)}
            />
          ) : null}
        </>
      ) : (
        <>
          <Heading>Check your email</Heading>
          <Body color="$textSoft">We sent a 6-digit code to {email.trim()}.</Body>
          <TextField
            label="6-digit code"
            value={code}
            onChangeText={setCode}
            error={error}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            autoCapitalize="none"
            autoCorrect={false}
            testID="code"
          />
          {notice ? (
            <Body role="status" color="$textSoft">
              {notice}
            </Body>
          ) : null}
          <Button label="Sign in" loading={busy} onPress={() => void verifyCode()} />
          {/* Both wait while a code is being sent or checked, so a tap can't race it. */}
          <Button
            label="Send a new code"
            variant="ghost"
            disabled={busy}
            onPress={() => void sendCode(true)}
          />
          <Button
            label="Use a different email"
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setStep("email");
              setError(undefined);
              setNotice(undefined);
            }}
          />
        </>
      )}
    </Page>
  );
}
