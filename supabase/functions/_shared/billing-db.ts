// Connects the billing handler (packages/catalog/src/handlers/billing.ts) to the database with a
// service-role client, following recs-db.ts. The billing_* SQL functions are only runnable by the
// service role. Database error messages are kept out of the thrown errors' text where they could
// quote a customer id.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CustomerConflictError, UnknownCustomerError, type BillingDb } from "@screenbuff/catalog";

type RpcError = { message: string; code?: string } | null;

function check<T>(what: string, r: { data: T; error: RpcError }): T {
  // Only the Postgres error code goes in the message: details could include a customer id.
  if (r.error) throw new Error(`${what} failed (${r.error.code ?? "error"})`);
  return r.data;
}

export function billingDb(sb: SupabaseClient): BillingDb {
  return {
    async customerFor(userId) {
      const data = check(
        "billing_customer_for",
        await sb.rpc("billing_customer_for", { p_user: userId }),
      );
      return typeof data === "string" && data !== "" ? data : null;
    },
    async setCustomer(userId, customer) {
      const r = await sb.rpc("billing_set_customer", { p_user: userId, p_customer: customer });
      // 23505: unique_violation on stripe_customer_id, so this customer is someone else's.
      if (r.error?.code === "23505") throw new CustomerConflictError();
      check("billing_set_customer", r);
    },
    async userForCustomer(customer) {
      const data = check(
        "billing_user_for_customer",
        await sb.rpc("billing_user_for_customer", { p_customer: customer }),
      );
      return typeof data === "string" && data !== "" ? data : null;
    },
    async applySubscription(u) {
      const r = await sb.rpc("billing_apply_subscription", {
        p_subscription: u.subscription,
        p_customer: u.customer,
        p_status: u.status,
        p_price: u.price,
        p_period_end: u.periodEnd,
        p_cancel_at_period_end: u.cancelAtPeriodEnd,
        p_event_at: u.eventAt,
      });
      if (r.error?.message.includes("unknown_customer")) throw new UnknownCustomerError();
      return check("billing_apply_subscription", r) === true;
    },
  };
}
