import "server-only";
import { createScreenbuffClient, type Database, type ScreenbuffClient } from "@screenbuff/db";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "../env";
import { createClient as createCookieClient } from "../supabase/server";

export type CardViewer = {
  /** Acts as the viewer, so RLS and can_see_user decide what the card may show. */
  client: ScreenbuffClient;
  /** The signed-in person, or null for a signed-out visitor (a link preview, say). */
  viewerId: string | null;
};

const BEARER = /^Bearer\s+(\S+)$/i;

/**
 * The Supabase client a card is drawn with. The phone app sends its sign-in as an
 * `Authorization: Bearer <access token>` header; the website sends its cookies. Only the public
 * key is used, never the service key. Returns null when a bearer token is sent but isn't valid.
 */
export async function cardViewer(request: Request): Promise<CardViewer | null> {
  const env = publicEnv();
  const header = request.headers.get("authorization");
  if (header) {
    const token = BEARER.exec(header)?.[1];
    if (!token) return null;
    const client = createSupabaseClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    // getUser checks the token with Supabase, so a made-up or expired one is refused.
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) return null;
    return { client, viewerId: data.user.id };
  }

  const client = await createCookieClient();
  const { data, error } = await client.auth.getUser();
  if (data.user) return { client, viewerId: data.user.id };
  // A broken or ended cookie session: draw it as a signed-out visitor would see it.
  if (error && error.name !== "AuthSessionMissingError") {
    return { client: createScreenbuffClient(env), viewerId: null };
  }
  return { client, viewerId: null };
}

/** The site's host name for the card footer (from SITE_URL), e.g. "screenbuff.vercel.app". */
export function siteHost(): string {
  return new URL(publicEnv().SITE_URL).host;
}

/** `?shape=` from the card's address. */
export function shapeParam(request: Request): string | null {
  return new URL(request.url).searchParams.get("shape");
}
