/** One way to pay for a supporter membership. */
export type SupporterPlanId = "monthly" | "yearly";
/** What people see beside each plan. A plan whose label is null is never offered. */
export type SupporterPlans = Record<SupporterPlanId, { label: string | null }>;

/**
 * The price shown for each plan; the price charged is set in Stripe, so change both together.
 * Null until sales are turned on.
 */
export const SUPPORTER_PLANS: SupporterPlans = {
  monthly: { label: null },
  yearly: { label: null },
};
