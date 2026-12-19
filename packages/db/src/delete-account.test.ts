import { FunctionsHttpError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  accountDeletionErrorCopy,
  cancelAndDeleteAccount,
  deleteAccountWarning,
} from "./delete-account";

function stub(cancel: { status: number; body: object }, deleteError: string | null = null) {
  const calls: string[] = [];
  const client = {
    functions: {
      invoke: vi.fn(async (name: string, { body }: { body: { action: string } }) => {
        calls.push(`${name}:${body.action}`);
        return cancel.status === 200
          ? { data: cancel.body, error: null }
          : {
              data: null,
              error: new FunctionsHttpError(
                new Response(JSON.stringify(cancel.body), { status: cancel.status }),
              ),
            };
      }),
    },
    rpc: vi.fn(async (name: string) => {
      calls.push(name);
      return { data: null, error: deleteError ? { message: deleteError } : null };
    }),
  } as unknown as ScreenbuffClient;
  return { client, calls };
}
const OK = { status: 200, body: { ok: true } };

describe("cancelAndDeleteAccount", () => {
  it("cancels memberships first, then deletes", async () => {
    const { client, calls } = stub(OK);
    expect(await cancelAndDeleteAccount(client)).toEqual({ ok: true });
    expect(calls).toEqual(["billing:cancel_all", "delete_my_account"]);
  });

  it.each([
    ["Stripe is unreachable", { status: 502, body: { error: "stripe_unavailable" } }],
    [
      "Stripe isn't set up but there is a customer",
      { status: 503, body: { error: "stripe_unavailable" } },
    ],
    ["our own error", { status: 500, body: { error: "internal" } }],
    ["the function is missing", { status: 404, body: {} }],
    ["an answer that doesn't say ok", { status: 200, body: {} }],
  ])("never deletes when cancelling fails: %s", async (_why, answer) => {
    const { client, calls } = stub(answer);
    expect(await cancelAndDeleteAccount(client)).toEqual({ error: "membership" });
    expect(calls).toEqual(["billing:cancel_all"]);
  });

  it("says the membership is the problem when the database still sees one", async () => {
    expect(await cancelAndDeleteAccount(stub(OK, "active_membership").client)).toEqual({
      error: "membership",
    });
  });

  it("says deleting failed when only that failed", async () => {
    expect(await cancelAndDeleteAccount(stub(OK, "boom").client)).toEqual({ error: "account" });
  });
});

describe("accountDeletionErrorCopy", () => {
  it("says the account is still there, and for a supporter that the membership is cancelled", () => {
    expect(accountDeletionErrorCopy("membership", true)).toBe(
      "We couldn't cancel your membership, so your account wasn't deleted. Try again in a moment.",
    );
    // Someone who never had one shouldn't be told they have a membership.
    expect(accountDeletionErrorCopy("membership", false)).toBe(
      "We couldn't check for a membership to cancel, so your account wasn't deleted. Try again in a moment.",
    );
    expect(accountDeletionErrorCopy("account", false)).toBe(
      "We couldn't delete your account just now. Try again in a moment.",
    );
    expect(accountDeletionErrorCopy("account", true)).toBe(
      "Your membership was cancelled, but your account wasn't deleted. Try again in a moment.",
    );
  });
});

describe("deleteAccountWarning", () => {
  it("mentions the membership only to people who may have one", () => {
    const base =
      "This deletes your account and everything in it. Ideas you suggested stay on the board without your name. You can't undo this.";
    expect(deleteAccountWarning(false)).toBe(base);
    expect(deleteAccountWarning(true)).toBe(
      `${base} Your membership is cancelled first, right away, so you won't be charged again.`,
    );
  });
});
