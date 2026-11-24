import type { Database, ScreenbuffClient } from "@screenbuff/db";
import { createBrowserClient } from "@supabase/ssr";
import { publicEnv } from "../env";

/** Supabase client for client components. The session lives in cookies the server can read. */
export function createClient(): ScreenbuffClient {
  const env = publicEnv();
  return createBrowserClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
}
