import { createClient, type SupabaseClient, type SupportedStorage } from "@supabase/supabase-js";
import type { PublicEnv } from "@screenbuff/config";
import type { Database } from "./database.types";

export type ScreenbuffClient = SupabaseClient<Database>;

// Mobile passes secure storage for the session; the web app uses @supabase/ssr in its own code.
export function createScreenbuffClient(
  env: PublicEnv,
  options?: { storage?: SupportedStorage; fetch?: typeof fetch },
): ScreenbuffClient {
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: options?.storage
      ? {
          storage: options.storage,
          persistSession: true,
          // Keeps the session fresh while the app is open (the app pauses this in the background).
          autoRefreshToken: true,
          // An app has no browser address bar to read a session from.
          detectSessionInUrl: false,
        }
      : {},
    ...(options?.fetch ? { global: { fetch: options.fetch } } : {}),
  });
}
