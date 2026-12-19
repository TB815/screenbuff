import type { ScreenbuffClient } from "@screenbuff/db";
import { setAnalyticsSink } from "@screenbuff/analytics";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteAccount,
  loadMembership,
  openMembership,
  salesOpen,
  supporterPageUrl,
} from "./membership";

const events: string[] = [];
beforeEach(() => {
  events.length = 0;
  setAnalyticsSink({
    capture: (event) => void events.push(event),
    identify: () => {},
    reset: () => void events.push("(reset)"),
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("deleteAccount", () => {
  function phone(cancel: { status: number; body: object }, deleteError: string | null = null) {
    const calls: string[] = [];
    const client = {
      functions: {
        invoke: async (name: string, { body }: { body: { action: string } }) => {
          calls.push(`${name}:${body.action}`);
          return cancel.status === 200
            ? { data: cancel.body, error: null }
            : {
                data: null,
                error: new FunctionsHttpError(
                  new Response(JSON.stringify(cancel.body), { status: cancel.status }),
                ),
              };
        },
      },
      rpc: async (name: string) => {
        calls.push(name);
        return { data: null, error: deleteError ? { message: deleteError } : null };
      },
      auth: {
        signOut: async ({ scope }: { scope: string }) => {
          calls.push(`signOut:${scope}`);
          return { error: null };
        },
      },
    } as unknown as ScreenbuffClient;
    return { client, calls };
  }
  const OK = { status: 200, body: { ok: true } };

  it("ends any membership, deletes the account, then forgets the session", async () => {
    const { client, calls } = phone(OK);
    expect(await deleteAccount(client)).toBeNull();
    expect(calls).toEqual(["billing:cancel_all", "delete_my_account", "signOut:local"]);
    expect(events).toEqual(["account_deleted", "(reset)"]);
  });

  it.each([
    ["Stripe is unreachable", { status: 502, body: { error: "stripe_unavailable" } }],
    ["the function is missing", { status: 404, body: {} }],
    ["the answer doesn't say ok", { status: 200, body: {} }],
  ])("keeps the account and the session when cancelling fails: %s", async (_why, answer) => {
    const { client, calls } = phone(answer);
    expect(await deleteAccount(client)).toBe("membership");
    expect(calls).toEqual(["billing:cancel_all"]);
    expect(events).toEqual([]);
  });

  it("stays signed in when only deleting fails", async () => {
    const { client, calls } = phone(OK, "boom");
    expect(await deleteAccount(client)).toBe("account");
    expect(calls).not.toContain("signOut:local");
    expect(events).toEqual([]);
  });
});

describe("openMembership", () => {
  it("opens Stripe's page and counts it", async () => {
    const open = vi.fn(async () => true);
    const ask = async () => ({ url: "https://billing.stripe.com/p/session/1" });
    expect(await openMembership(ask, open)).toBeNull();
    expect(open).toHaveBeenCalledWith("https://billing.stripe.com/p/session/1");
    expect(events).toEqual(["supporter_portal_opened"]);
  });
  it.each([
    "https://billing.stripe.com.evil.test/",
    "https://billing.stripe.com@evil.test/",
    "http://billing.stripe.com/",
    "javascript:alert(1)",
  ])("never opens %s", async (url) => {
    const open = vi.fn(async () => true);
    expect(await openMembership(async () => ({ url }), open)).toBe("internal");
    expect(open).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });
  it("passes on billing's error, and a phone that can't open the page", async () => {
    const open = vi.fn(async () => true);
    expect(await openMembership(async () => ({ error: "no_customer" }), open)).toBe("no_customer");
    expect(open).not.toHaveBeenCalled();
    const ask = async () => ({ url: "https://billing.stripe.com/p" });
    expect(await openMembership(ask, () => Promise.reject(new Error("no browser")))).toBe(
      "internal",
    );
    expect(events).toEqual([]);
  });
});

describe("loadMembership", () => {
  const client = (profile: object | null, billing: boolean | Error) =>
    ({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
      from: () => ({
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: profile, error: null }) }),
        }),
      }),
      rpc: async () => {
        if (billing instanceof Error) throw billing;
        return { data: billing, error: null };
      },
    }) as unknown as ScreenbuffClient;

  it("counts a supporter or a billing account as a member", async () => {
    const me = (supporter: boolean) => ({ supporter, early_access: supporter });
    expect(await loadMembership(client(me(false), false))).toEqual({
      status: "ok",
      data: { supporter: false, member: false, earlyAccess: false },
    });
    expect(await loadMembership(client(me(true), new Error("offline")))).toEqual({
      status: "ok",
      data: { supporter: true, member: true, earlyAccess: true },
    });
    expect(await loadMembership(client(me(false), true))).toMatchObject({
      data: { supporter: false, member: true },
    });
  });
});

describe("joining", () => {
  it("opens the website's supporter page", () => {
    expect(supporterPageUrl("https://screenbuff.test/")).toBe("https://screenbuff.test/supporter");
    expect(supporterPageUrl("https://screenbuff.test")).toBe("https://screenbuff.test/supporter");
  });
  it("isn't offered by default, nor when switched on without a price to show", () => {
    expect(salesOpen()).toBe(false);
    vi.stubEnv("EXPO_PUBLIC_SUPPORTER_SALES", "off");
    expect(salesOpen()).toBe(false);
  });
});
