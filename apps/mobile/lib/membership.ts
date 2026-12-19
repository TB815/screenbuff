// Supporter memberships on the phone, as plain functions so they can be tested without one. Joining
// and paying happen on the website; nothing here shows a price.
import { resetAnalytics, track } from "@screenbuff/analytics";
import {
  cancelAndDeleteAccount,
  getMyProfile,
  hasBillingAccount,
  isStripeUrl,
  supporterSalesOpen,
  type AccountDeletionError,
  type BillingError,
  type BillingPage,
  type Loaded,
  type ScreenbuffClient,
} from "@screenbuff/db";

/** Whether to offer joining. (Expo only copies the setting in when it is written out in full.) */
export function salesOpen(): boolean {
  return supporterSalesOpen(process.env.EXPO_PUBLIC_SUPPORTER_SALES);
}

/** The website's page for joining. `siteUrl` is the app's SITE_URL setting. */
export function supporterPageUrl(siteUrl: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/supporter`;
}

export type Membership = {
  supporter: boolean;
  /** A supporter, or has a billing account, so there may be a membership to manage or cancel. */
  member: boolean;
  earlyAccess: boolean;
};

export async function loadMembership(client: ScreenbuffClient): Promise<Loaded<Membership>> {
  const [me, billing] = await Promise.all([getMyProfile(client), hasBillingAccount(client)]);
  if (!me) return { status: "unavailable" };
  // `?? false`: the app can be newer than the database for a few minutes.
  const supporter = me.supporter ?? false;
  return {
    status: "ok",
    data: { supporter, member: supporter || billing, earlyAccess: me.early_access ?? false },
  };
}

/**
 * Asks billing for Stripe's page and opens it, but only if it really is Stripe's. Returns why it
 * didn't open (billingErrorCopy has the words), or null.
 */
export async function openMembership(
  ask: () => Promise<BillingPage>,
  open: (url: string) => Promise<unknown>,
): Promise<BillingError | null> {
  const page = await ask();
  if ("error" in page) return page.error;
  if (!isStripeUrl(page.url)) return "internal";
  try {
    await open(page.url);
  } catch {
    return "internal";
  }
  track("supporter_portal_opened");
  return null;
}

/**
 * Ends any membership, deletes the account, then forgets the session on this phone (the gate goes to
 * sign-in). Returns what stopped it, or null. If ending the membership fails, nothing is deleted.
 */
export async function deleteAccount(
  client: ScreenbuffClient,
): Promise<AccountDeletionError | null> {
  const result = await cancelAndDeleteAccount(client);
  if ("error" in result) return result.error;
  track("account_deleted");
  resetAnalytics();
  await client.auth.signOut({ scope: "local" });
  return null;
}
