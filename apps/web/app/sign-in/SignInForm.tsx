"use client";

import { identify, track } from "@screenbuff/analytics";
import { SUPPORT_EMAIL } from "@screenbuff/config";
import { isBannedAuthError, isCaptchaError } from "@screenbuff/db";
import { Body, Button, Heading, TextField, Wordmark } from "@screenbuff/ui";
import { useRef, useState, type KeyboardEvent } from "react";
import { createClient } from "../../lib/supabase/browser";
import { Page } from "../components/Page";
import { HumanCheck, type HumanCheckHandle } from "../components/Turnstile";

const copy = {
  badEmail: "Enter your email address, like name@example.com.",
  sendFailed: "We couldn't send a code just now. Check the address, wait a moment and try again.",
  badCode: "Enter the 6-digit code from your email.",
  wrongCode: "That code didn't work. Check your email or send a new one.",
  oauthFailed: "That sign-in didn't finish. Try again, or use your email instead.",
  // Signed out, nobody can read their own standing, so there is no end date to show.
  suspended: `This account is suspended. If you think we got this wrong, email ${SUPPORT_EMAIL}.`,
  resent: "We sent a new code. It works for 10 minutes.",
};

type Provider = "google" | "apple";

interface Props {
  googleEnabled: boolean;
  appleEnabled: boolean;
  oauthFailed: boolean;
  /** Turns on the bot check before a code is sent. Unset: no check, and nothing from Cloudflare. */
  siteKey: string | undefined;
}

// Lets Enter in a field do the same as the main button.
function onEnter(action: () => void) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) action();
  };
}

export function SignInForm({ googleEnabled, appleEnabled, oauthFailed, siteKey }: Props) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>(
    oauthFailed ? copy.oauthFailed : undefined,
  );
  const [notice, setNotice] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const check = useRef<HumanCheckHandle>(null);

  async function sendCode(resend = false) {
    // The bot check can take a while, and Enter still works meanwhile: one request at a time.
    if (siteKey && busy) return;
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError(copy.badEmail);
      return;
    }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    setCheckFailed(false);
    let captchaToken: string | undefined;
    if (siteKey) {
      const result = (await check.current?.getToken()) ?? { kind: "unavailable" };
      if (result.kind === "cancelled") return;
      // No token (the check wasn't passed, or an ad blocker stopped it): ask anyway. Supabase is what
      // enforces the check: with its setting on it refuses, and with it off nobody is locked out for
      // nothing.
      if (result.kind === "token") captchaToken = result.token;
    }
    const { error: sendError } = await createClient().auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: true, ...(captchaToken ? { captchaToken } : {}) },
    });
    setBusy(false);
    if (sendError) {
      // That token is used up, whatever went wrong.
      if (captchaToken) check.current?.prepare();
      if (siteKey && isCaptchaError(sendError)) {
        setCheckFailed(true);
        return;
      }
      setError(isBannedAuthError(sendError) ? copy.suspended : copy.sendFailed);
      return;
    }
    // The address may have been edited while the bot check ran: keep the one the code went to.
    if (siteKey) setEmail(address);
    setCode("");
    setStep("code");
    if (resend) setNotice(copy.resent);
  }

  async function verifyCode() {
    if (siteKey && busy) return; // As in sendCode: a new code may be on its way.
    const token = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(token)) {
      setError(copy.badCode);
      return;
    }
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    setCheckFailed(false);
    const { data, error: verifyError } = await createClient().auth.verifyOtp({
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
    // A full page load, so the server sees the new session. The gate in proxy.ts
    // sends people without a username to onboarding first.
    window.location.assign("/home");
  }

  async function continueWith(provider: Provider) {
    setError(undefined);
    const { error: oauthError } = await createClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) setError(copy.oauthFailed);
  }

  return (
    <Page>
      <Wordmark />
      {step === "email" ? (
        <>
          <Heading>Sign in or sign up</Heading>
          <Body color="$textSoft">We&apos;ll email you a 6-digit code. No password needed.</Body>
          <div onKeyDown={onEnter(() => void sendCode())}>
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              error={error}
              keyboardType="email-address"
              autoComplete="email"
            />
          </div>
          <Button label="Send me a code" loading={busy} onPress={() => void sendCode()} />
          {googleEnabled ? (
            <Button
              label="Continue with Google"
              variant="secondary"
              onPress={() => void continueWith("google")}
            />
          ) : null}
          {appleEnabled ? (
            <Button
              label="Continue with Apple"
              variant="secondary"
              onPress={() => void continueWith("apple")}
            />
          ) : null}
          {siteKey ? (
            <HumanCheck
              key="email"
              ref={check}
              siteKey={siteKey}
              startNow
              failed={checkFailed}
              onTicked={() => setCheckFailed(false)}
            />
          ) : null}
        </>
      ) : (
        <>
          <Heading>Check your email</Heading>
          <Body color="$textSoft">We sent a 6-digit code to {email.trim()}.</Body>
          <div onKeyDown={onEnter(() => void verifyCode())}>
            <TextField
              label="6-digit code"
              value={code}
              onChangeText={setCode}
              error={error}
              keyboardType="number-pad"
              autoComplete="one-time-code"
            />
          </div>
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
              setCheckFailed(false);
            }}
          />
          {/* A new code needs its own check, which waits until one is asked for. */}
          {siteKey ? (
            <HumanCheck
              key="code"
              ref={check}
              siteKey={siteKey}
              startNow={false}
              failed={checkFailed}
              onTicked={() => setCheckFailed(false)}
            />
          ) : null}
        </>
      )}
    </Page>
  );
}
