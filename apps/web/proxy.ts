import type { NextRequest } from "next/server";
import { updateSession } from "./lib/supabase/proxy";

// Next.js 16 calls this file "proxy" (it used to be "middleware").
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Every page, but not API routes, share-card images (/card/..., which must work signed out and
  // never be redirected), the phone app's bot check (/app-check, which uses no session), Next.js
  // internals (build files, dev reloading) or images.
  matcher: [
    "/((?!api/|card/|app-check$|_next/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
