import { createScreenbuffClient } from "@screenbuff/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRenewal, readSession, RENEWAL_LIMIT_MS, withTimeLimit } from "./renewal";

const RENEW = "https://api.test/auth/v1/token?grant_type=refresh_token";
/** A request that never answers, but does stop when it is aborted. */
const hung = () =>
  vi.fn(
    (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        const stop = () => reject(new Error("aborted"));
        if (init?.signal?.aborted) stop();
        init?.signal?.addEventListener("abort", stop);
      }),
  );

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the time limit", () => {
  it("covers renewing a sign-in, and nothing else", () => {
    expect(isRenewal(RENEW)).toBe(true);
    for (const path of [
      "/auth/v1/verify",
      "/auth/v1/otp",
      "/rest/v1/logs?token=refresh_token",
      "/functions/v1/import",
    ]) {
      expect(isRenewal(`https://api.test${path}`)).toBe(false);
    }
  });

  it("stops a renewal that hangs", async () => {
    const result = expect(withTimeLimit(hung() as typeof fetch)(RENEW)).rejects.toThrow("aborted");
    await vi.advanceTimersByTimeAsync(RENEWAL_LIMIT_MS);
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stops when the caller's own signal does, even one that already has", async () => {
    const caller = new AbortController();
    const early = expect(
      withTimeLimit(hung() as typeof fetch)(RENEW, { signal: caller.signal }),
    ).rejects.toThrow("aborted");
    caller.abort();
    await early;
    await expect(
      withTimeLimit(hung() as typeof fetch)(RENEW, { signal: caller.signal }),
    ).rejects.toThrow("aborted");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves every other request exactly as it was", () => {
    const send = hung();
    const init = { method: "POST" };
    void withTimeLimit(send as typeof fetch)("https://api.test/rest/v1/rpc/save_log", init);
    expect(send.mock.calls[0]?.[1]).toBe(init);
    expect(vi.getTimerCount()).toBe(0);
  });
});

// Against the installed auth-js: it remembers a failed renewal for a minute, and tells listeners
// there is no session. If an update changes that, these say so.
describe("asking for an expired session again", () => {
  const user = { id: "ann", aud: "authenticated", app_metadata: {}, user_metadata: {} };
  const setUp = (signedIn = true) => {
    const saved = new Map<string, string>();
    const now = Math.floor(Date.now() / 1000);
    const session = { access_token: "a.b.c", refresh_token: "old", token_type: "bearer", user };
    if (signedIn)
      saved.set(
        "sb-api-auth-token",
        JSON.stringify({ ...session, expires_in: 3600, expires_at: now - 60 }),
      );
    let online = false;
    const send = vi.fn(async () => {
      if (!online) throw new Error("Network request failed");
      const body = { ...session, refresh_token: "new", expires_in: 3600 };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const client = createScreenbuffClient(
      { SUPABASE_URL: "https://api.test", SUPABASE_ANON_KEY: "anon" } as Parameters<
        typeof createScreenbuffClient
      >[0],
      {
        fetch: withTimeLimit(send as unknown as typeof fetch),
        storage: {
          getItem: (key) => saved.get(key) ?? null,
          setItem: (key, value) => void saved.set(key, value),
          removeItem: (key) => void saved.delete(key),
        },
      },
    );
    void client.auth.stopAutoRefresh();
    return { client, send, saved, connect: () => (online = true) };
  };

  it("starts a new attempt without signing the person out", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client, send, saved, connect } = setUp();
    const events: [string, boolean][] = [];
    client.auth.onAuthStateChange((event, next) => void events.push([event, next !== null]));

    const first = readSession(client.auth, { again: false });
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await first).toBe("unknown");
    expect(events).toEqual([["INITIAL_SESSION", false]]);
    expect(saved.has("sb-api-auth-token")).toBe(true);

    connect();
    const tries = send.mock.calls.length;
    expect(await readSession(client.auth, { again: false })).toBe("unknown");
    expect(send.mock.calls.length).toBe(tries);
    expect(await readSession(client.auth, { again: true })).toEqual({ userId: "ann" });
    expect(send.mock.calls.length).toBe(tries + 1);
  });

  it("is signed out when nothing is saved", async () => {
    const { client } = setUp(false);
    expect(await readSession(client.auth, { again: false })).toEqual({ userId: null });
  });
});
