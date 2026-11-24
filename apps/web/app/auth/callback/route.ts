import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "../../../lib/supabase/server";

// Google and Apple send people back here with a one-time code, which we swap for a session.
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    // /home, and the gate sends new people (no username yet) to onboarding.
    if (!error) return NextResponse.redirect(`${origin}/home`);
  }
  return NextResponse.redirect(`${origin}/sign-in?error=oauth`);
}
