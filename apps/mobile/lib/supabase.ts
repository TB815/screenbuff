import { createScreenbuffClient, type ScreenbuffClient } from "@screenbuff/db";
import { publicEnv } from "./env";
import { withTimeLimit } from "./renewal";
import { sessionStorage } from "./session-storage";

let client: ScreenbuffClient | undefined;

/** The app's one Supabase client. The session is kept in the phone's secure store. */
export function supabase(): ScreenbuffClient {
  client ??= createScreenbuffClient(publicEnv(), {
    storage: sessionStorage,
    fetch: withTimeLimit((input, init) => fetch(input, init)),
  });
  return client;
}
