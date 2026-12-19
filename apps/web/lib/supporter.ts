// The supporter page's rules, as plain functions so they can be tested without a browser.
import { supporterSalesOpen } from "@screenbuff/db";

/**
 * Whether the site offers memberships: NEXT_PUBLIC_SUPPORTER_SALES is "on" and a plan has a price
 * label. Read here rather than in env.ts, which throws when the site has no settings at all.
 */
export function salesOpen(): boolean {
  return supporterSalesOpen(process.env.NEXT_PUBLIC_SUPPORTER_SALES);
}

/** How someone came back from Stripe's payment page (?checkout=), if they did. */
export type CheckoutResult = "done" | "cancelled" | null;

export function checkoutResult(param: string | string[] | undefined): CheckoutResult {
  return param === "done" || param === "cancelled" ? param : null;
}

/** What /supporter shows under the perks. */
export function supporterPage(state: {
  salesOpen: boolean;
  signedIn: boolean;
  /** The flag on their profile, which Stripe's webhook sets shortly after they pay. */
  supporter: boolean;
  checkout: CheckoutResult;
  /** Billing said they already have a membership or a payment in progress. */
  hasOne: boolean;
}): { message: string | null; note: string | null; action: "manage" | "buy" | "soon" } {
  const paid = state.checkout === "done";
  // Just paid counts as having one, so nobody buys twice while Stripe confirms the first.
  const manage = state.signedIn && (state.supporter || state.hasOne || paid);
  return {
    message: paid
      ? "Thanks for supporting Screenbuff!"
      : state.checkout === "cancelled"
        ? "No charge was made."
        : null,
    note:
      paid && !state.supporter
        ? "Your badge shows up once the payment is confirmed, usually within a minute or two."
        : null,
    action: manage ? "manage" : state.salesOpen ? "buy" : "soon",
  };
}
