import { parsePublicEnv, type PublicEnv } from "@screenbuff/config";

type Source = Record<string, string | undefined>;

/** Maps the EXPO_PUBLIC_ variables onto the shared, unprefixed keys and checks them. */
export function publicEnvFrom(source: Source): PublicEnv {
  return parsePublicEnv({
    SUPABASE_URL: source.EXPO_PUBLIC_SUPABASE_URL,
    SUPABASE_ANON_KEY: source.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    POSTHOG_KEY: source.EXPO_PUBLIC_POSTHOG_KEY,
    SENTRY_DSN: source.EXPO_PUBLIC_SENTRY_DSN,
    AUTH_APPLE_ENABLED: source.EXPO_PUBLIC_AUTH_APPLE_ENABLED,
    AUTH_GOOGLE_ENABLED: source.EXPO_PUBLIC_AUTH_GOOGLE_ENABLED,
    SITE_URL: source.EXPO_PUBLIC_SITE_URL,
    SITE_INDEXING: source.EXPO_PUBLIC_SITE_INDEXING,
  });
}

let cached: PublicEnv | undefined;

/** The app's public settings, baked into the app when it is bundled. */
export function publicEnv(): PublicEnv {
  // Expo only copies EXPO_PUBLIC_ values into the app when each one is written out in full
  // like this, so they can't be read in a loop.
  cached ??= publicEnvFrom({
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    EXPO_PUBLIC_POSTHOG_KEY: process.env.EXPO_PUBLIC_POSTHOG_KEY,
    EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
    EXPO_PUBLIC_AUTH_APPLE_ENABLED: process.env.EXPO_PUBLIC_AUTH_APPLE_ENABLED,
    EXPO_PUBLIC_AUTH_GOOGLE_ENABLED: process.env.EXPO_PUBLIC_AUTH_GOOGLE_ENABLED,
    EXPO_PUBLIC_SITE_URL: process.env.EXPO_PUBLIC_SITE_URL,
    EXPO_PUBLIC_SITE_INDEXING: process.env.EXPO_PUBLIC_SITE_INDEXING,
  });
  return cached;
}
