import { parsePublicEnv, type PublicEnv } from "@screenbuff/config";

type Source = Record<string, string | undefined>;

/** Maps the NEXT_PUBLIC_ variables onto the shared, unprefixed keys and checks them. */
export function publicEnvFrom(source: Source): PublicEnv {
  return parsePublicEnv({
    SUPABASE_URL: source.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_ANON_KEY: source.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    POSTHOG_KEY: source.NEXT_PUBLIC_POSTHOG_KEY,
    SENTRY_DSN: source.NEXT_PUBLIC_SENTRY_DSN,
    AUTH_APPLE_ENABLED: source.NEXT_PUBLIC_AUTH_APPLE_ENABLED,
    AUTH_GOOGLE_ENABLED: source.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED,
    SITE_URL: source.NEXT_PUBLIC_SITE_URL,
    SITE_INDEXING: source.NEXT_PUBLIC_SITE_INDEXING,
  });
}

let cached: PublicEnv | undefined;

/** The app's public settings. Works on the server and in the browser. */
export function publicEnv(): PublicEnv {
  // Next.js only copies NEXT_PUBLIC_ values into the browser code when each one is
  // written out in full like this, so they can't be read in a loop.
  cached ??= publicEnvFrom({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_AUTH_APPLE_ENABLED: process.env.NEXT_PUBLIC_AUTH_APPLE_ENABLED,
    NEXT_PUBLIC_AUTH_GOOGLE_ENABLED: process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SITE_INDEXING: process.env.NEXT_PUBLIC_SITE_INDEXING,
  });
  return cached;
}
