// Renewing a sign-in that ran out while the app was closed.
import type { ScreenbuffClient } from "@screenbuff/db";
import type { SessionAnswer } from "./auth-store";

/** How long one request to renew a sign-in may take. */
export const RENEWAL_LIMIT_MS = 20_000;

/** Whether a request renews a sign-in. */
export function isRenewal(url: string): boolean {
  return /\/auth\/v1\/token\?(.*&)?grant_type=refresh_token(&|$)/.test(url);
}

/**
 * A fetch that stops a renewal that hangs: everything else waits for it, so it must end to be tried
 * again. Trying again is safe, as the server takes the previous token when its answer got lost. No
 * other request has a limit: a save, or a sign-in code that works once, may have reached the server.
 */
export function withTimeLimit(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = typeof input === "string" ? input : "url" in input ? input.url : input.href;
    if (!isRenewal(url)) return send(input, init);
    const controller = new AbortController();
    const stop = () => controller.abort();
    const caller = init?.signal;
    if (caller?.aborted) stop();
    caller?.addEventListener("abort", stop);
    // After an answer it keeps running, as the body can hang too. Stopping a finished one does nothing.
    const timer = setTimeout(stop, RENEWAL_LIMIT_MS);
    try {
      return await send(input, { ...init, signal: controller.signal });
    } catch (error) {
      clearTimeout(timer);
      caller?.removeEventListener("abort", stop);
      throw error;
    }
  };
}

/**
 * Who the saved session is for. auth-js keeps a session it couldn't renew, but answers from memory for
 * a minute after a failure; `again` clears that, so "Try again" makes a new attempt. It has no public
 * way to do so: renewal.test.ts checks this against the installed version.
 */
export async function readSession(
  auth: ScreenbuffClient["auth"],
  { again }: { again: boolean },
): Promise<SessionAnswer> {
  if (again) (auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
  const { data, error } = await auth.getSession();
  if (data.session) return { userId: data.session.user.id };
  // Any other failure means the session is over, and auth-js has removed it.
  return error?.name === "AuthRetryableFetchError" ? "unknown" : { userId: null };
}
