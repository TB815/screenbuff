import type { Metadata } from "next";
import { publicEnv } from "../../lib/env";
import { turnstileSiteKey } from "../../lib/turnstile";
import { SignInForm } from "./SignInForm";

export function generateMetadata(): Metadata {
  return { title: "Sign in" };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // Reading searchParams first makes this page per-request, so the build never needs the settings.
  const { error } = await searchParams;
  const env = publicEnv();
  return (
    <SignInForm
      googleEnabled={env.AUTH_GOOGLE_ENABLED}
      appleEnabled={env.AUTH_APPLE_ENABLED}
      oauthFailed={error === "oauth"}
      siteKey={turnstileSiteKey()}
    />
  );
}
