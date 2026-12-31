import type { Database } from "@screenbuff/db";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "../env";
import { proxyDestination } from "./proxy-destination";

/**
 * Runs before every page: refreshes the sign-in session cookies, then applies the
 * shared gate (signed out, no username yet, or ready) and redirects if needed.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const env = publicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // getUser() checks the session with Supabase (and refreshes it), so it can't be faked.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [profile, agreement] = user
    ? await Promise.all([
        supabase.from("profiles").select("username, onboarded_at").eq("id", user.id).maybeSingle(),
        supabase.rpc("needs_to_agree"),
      ])
    : [];

  const destination = proxyDestination({ user, profile, agreement }, request.nextUrl.pathname);
  if (!destination) return response;

  const url = request.nextUrl.clone();
  url.pathname = destination;
  url.search = "";
  const redirect = NextResponse.redirect(url);
  // Keep any refreshed session cookies and no-cache headers on the redirect.
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  for (const header of ["cache-control", "expires", "pragma"]) {
    const value = response.headers.get(header);
    if (value) redirect.headers.set(header, value);
  }
  return redirect;
}
