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

/** What the "Delete your account?" question says. `member`: as in accountDeletionErrorCopy. */
export function deleteAccountWarning(member: boolean): string {
  const warning =
    "This deletes your account and everything in it. Ideas you suggested stay on the board without your name. You can't undo this.";
  return member
    ? `${warning} Your membership is cancelled first, right away, so you won't be charged again.`
    : warning;
}

/**
 * What to say when the account wasn't deleted. `member`: they are a supporter or have a billing
 * account (hasBillingAccount).
 */
export function accountDeletionErrorCopy(error: AccountDeletionError, member: boolean): string {
  if (error === "membership") {
    return member
      ? "We couldn't cancel your membership, so your account wasn't deleted. Try again in a moment."
      : "We couldn't check for a membership to cancel, so your account wasn't deleted. Try again in a moment.";
  }
  return member
    ? "Your membership was cancelled, but your account wasn't deleted. Try again in a moment."
    : "We couldn't delete your account just now. Try again in a moment.";
}
