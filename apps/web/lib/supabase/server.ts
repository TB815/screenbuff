import type { Database, ScreenbuffClient } from "@screenbuff/db";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicEnv } from "../env";

/** Supabase client for server components and route handlers, signed in as the visitor. */
export async function createClient(): Promise<ScreenbuffClient> {
  // Read cookies first: it marks the page as per-visitor, so `next build` never
  // pre-renders it and never needs the Supabase settings at build time.
  const cookieStore = await cookies();
  const env = publicEnv();
  return createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server components can't set cookies. That's fine: proxy.ts refreshes the session.
        }
      },
    },
  });
}
