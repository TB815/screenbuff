import type { Metadata } from "next";
import { publicEnv } from "../../lib/env";
import { SignInForm } from "./SignInForm";

export function generateMetadata(): Metadata {
  return { title: "Sign in" };
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const env = publicEnv();
  const { error } = await searchParams;
  return (
    <SignInForm
      googleEnabled={env.AUTH_GOOGLE_ENABLED}
      appleEnabled={env.AUTH_APPLE_ENABLED}
      oauthFailed={error === "oauth"}
    />
  );
}
