import type { Database, ScreenbuffClient } from "@screenbuff/db";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "../env";

/**
 * A signed-out Supabase client (the public key only, never the service key), so the database's
 * own rules limit every answer to what a stranger could see. Used for the sitemap.
 */
export function createAnonClient(): ScreenbuffClient {
  const env = publicEnv();
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
