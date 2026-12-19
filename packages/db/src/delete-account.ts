import type { ScreenbuffClient } from "./client";
import { ActiveMembershipError, deleteMyAccount } from "./profile";
import { cancelAllMemberships } from "./supporter";

/** What stopped it: ending the membership, or (after that worked) deleting the account. */
export type AccountDeletionError = "membership" | "account";

/**
 * Deletes the signed-in person's account, ending any membership first so nobody is charged for an
 * account that is gone. If ending it fails for any reason, the account is not deleted. Someone who
 * never had a membership passes the first step without Stripe being involved (or set up) at all.
 */
export async function cancelAndDeleteAccount(
  client: ScreenbuffClient,
): Promise<{ ok: true } | { error: AccountDeletionError }> {
  const cancelled = await cancelAllMemberships(client);
  if ("error" in cancelled) return { error: "membership" };
  try {
    await deleteMyAccount(client);
  } catch (error) {
    return { error: error instanceof ActiveMembershipError ? "membership" : "account" };
  }
  return { ok: true };
}

/** What to say when the account wasn't deleted. `supporter`: whether they had a membership. */
export function accountDeletionErrorCopy(error: AccountDeletionError, supporter: boolean): string {
  if (error === "membership") {
    return supporter
      ? "We couldn't cancel your membership, so your account wasn't deleted. Try again in a moment."
      : "We couldn't check for a membership to cancel, so your account wasn't deleted. Try again in a moment.";
  }
  return supporter
    ? "Your membership was cancelled, but we couldn't delete your account just now. Try again in a moment."
    : "We couldn't delete your account just now. Try again in a moment.";
}
