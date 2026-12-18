// The `billing` Edge Function's logic: supporter memberships paid through Stripe (website only).
// Two callers:
// - a signed-in person on the website: `{ action: "checkout", plan }` gives them a Stripe Checkout
//   page, `{ action: "portal" }` a page to change their card or cancel. Both answer `{ url }`.
//   Checkout is refused (sales_off) unless the SUPPORTER_SALES switch is "on", that plan's Stripe
//   price is set and the Stripe key is set, so nobody can be charged while sales are off, even by
//   calling the function directly. The portal works whenever a person has a Stripe customer, so a
//   supporter can always cancel.
// - Stripe's webhook, which says when a subscription starts, changes or ends. It is trusted only
//   with a valid Stripe-Signature (see verifyStripeSignature); anything else changes nothing.
//
// Event order: our checkout links the person to their Stripe customer *before* sending them to
// Stripe, so subscription events normally find the customer. If a subscription event still arrives
// for a customer we don't know (say checkout.session.completed hasn't linked it yet), we answer 500:
// Stripe retries failed webhooks for up to three days, and by then the link exists. The same 500
// keeps an unrelated customer from ever changing anyone's supporter status.
//
// Logs never include user ids, customer ids, emails, keys or signatures.
import { StripeError, verifyStripeSignature, type Stripe } from "../stripe.ts";

/** One Stripe subscription as of one event, for billing_apply_subscription. Times are ISO strings. */
export type SubscriptionUpdate = {
  subscription: string;
  customer: string;
  status: string;
  price: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  eventAt: string;
};

/** The Stripe customer id is already linked to someone else (Postgres 23505). */
export class CustomerConflictError extends Error {
  constructor() {
    super("billing customer belongs to another person");
    this.name = "CustomerConflictError";
  }
}

/** billing_apply_subscription raised unknown_customer. */
export class UnknownCustomerError extends Error {
  constructor() {
    super("unknown_customer");
    this.name = "UnknownCustomerError";
  }
}

/** What billing needs from the database: the billing_* SQL functions (service role only). */
export type BillingDb = {
  /** public.billing_customer_for; null when the person has no Stripe customer yet. */
  customerFor(userId: string): Promise<string | null>;
  /** public.billing_set_customer. Throws CustomerConflictError when the customer is someone else's. */
  setCustomer(userId: string, customer: string): Promise<void>;
  /** public.billing_user_for_customer; null when the customer isn't ours. */
  userForCustomer(customer: string): Promise<string | null>;
  /** public.billing_apply_subscription; the person's supporter flag after it. Throws UnknownCustomerError. */
  applySubscription(update: SubscriptionUpdate): Promise<boolean>;
};

export type BillingDeps = {
  db: BillingDb;
  /** null when STRIPE_SECRET_KEY isn't set: no checkout, no portal. */
  stripe: Stripe | null;
  /** null when STRIPE_WEBHOOK_SECRET isn't set: every webhook is refused. */
  webhookSecret: string | null;
  /** SUPPORTER_SALES === "on". */
  salesOn: boolean;
  /** Stripe price ids (STRIPE_PRICE_MONTHLY / STRIPE_PRICE_YEARLY); a missing one isn't sold. */
  prices: { monthly?: string; yearly?: string };
  /** The website's address, without a trailing slash. */
  siteUrl: string;
  nowSeconds: () => number;
  /** Warnings that need a person to look (never pass ids or emails). */
  warn: (message: string) => void;
};

export type BillingInput =
  | { kind: "user"; userId: string | null; body: unknown }
  | { kind: "webhook"; payload: string; signature: string };

export type BillingErrorCode =
  | "sales_off"
  | "no_customer"
  | "bad_request"
  | "unauthorized"
  | "stripe_unavailable"
  | "bad_signature"
  | "unknown_customer"
  | "internal";

export type BillingResult =
  | { status: 200; body: { url: string } | { received: true; ignored?: true } }
  | { status: number; body: { error: BillingErrorCode } };

const fail = (status: number, error: BillingErrorCode): BillingResult => ({
  status,
  body: { error },
});
const received = (ignored = false): BillingResult => ({
  status: 200,
  body: ignored ? { received: true, ignored: true } : { received: true },
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleBillingRequest(
  deps: BillingDeps,
  input: BillingInput,
): Promise<BillingResult> {
  return input.kind === "webhook"
    ? handleWebhook(deps, input.payload, input.signature)
    : handleUser(deps, input.userId, input.body);
}

// ---------------------------------------------------------------- the website's requests

async function handleUser(
  deps: BillingDeps,
  userId: string | null,
  body: unknown,
): Promise<BillingResult> {
  if (!userId) return fail(401, "unauthorized");
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  if (b?.action === "checkout" && (b.plan === "monthly" || b.plan === "yearly"))
    return checkout(deps, userId, b.plan);
  if (b?.action === "portal") return portal(deps, userId);
  return fail(400, "bad_request");
}

async function checkout(
  deps: BillingDeps,
  userId: string,
  plan: "monthly" | "yearly",
): Promise<BillingResult> {
  const price = deps.prices[plan];
  if (!deps.salesOn || !price || !deps.stripe) return fail(503, "sales_off");
  const stripe = deps.stripe;
  try {
    let customer = await deps.db.customerFor(userId);
    if (!customer) {
      customer = (await stripe.createCustomer({ userId })).id;
      // Linked before Checkout opens, so the subscription events that follow find this person.
      await deps.db.setCustomer(userId, customer);
    }
    const { url } = await stripe.createCheckoutSession({
      customer,
      price,
      successUrl: `${deps.siteUrl}/supporter?checkout=done`,
      cancelUrl: `${deps.siteUrl}/supporter?checkout=cancelled`,
      userId,
    });
    return { status: 200, body: { url } };
  } catch (err) {
    return userError(deps, "checkout", err);
  }
}

async function portal(deps: BillingDeps, userId: string): Promise<BillingResult> {
  try {
    const customer = await deps.db.customerFor(userId);
    if (!customer) return fail(404, "no_customer");
    if (!deps.stripe) return fail(503, "stripe_unavailable");
    const { url } = await deps.stripe.createPortalSession({
      customer,
      returnUrl: `${deps.siteUrl}/supporter`,
    });
    return { status: 200, body: { url } };
  } catch (err) {
    return userError(deps, "portal", err);
  }
}

function userError(deps: BillingDeps, what: string, err: unknown): BillingResult {
  if (err instanceof StripeError) {
    deps.warn(`billing: ${what} failed at Stripe (${err.status} ${err.code})`);
    return fail(502, "stripe_unavailable");
  }
  if (err instanceof CustomerConflictError)
    deps.warn(`billing: ${what} found a customer linked to someone else`);
  else deps.warn(`billing: ${what} failed (${err instanceof Error ? err.name : "error"})`);
  return fail(500, "internal");
}

// ---------------------------------------------------------------- Stripe's webhook

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Obj) : null;
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
/** A Stripe reference: an id string, or the expanded object with an id. */
const ref = (v: unknown): string | null => str(v) ?? str(obj(v)?.id);
const iso = (seconds: unknown): string | null =>
  typeof seconds === "number" && Number.isFinite(seconds)
    ? new Date(seconds * 1000).toISOString()
    : null;

async function handleWebhook(
  deps: BillingDeps,
  payload: string,
  signature: string,
): Promise<BillingResult> {
  if (!deps.webhookSecret) return fail(503, "sales_off");
  if (!(await verifyStripeSignature(payload, signature, deps.webhookSecret, deps.nowSeconds()))) {
    return fail(400, "bad_signature");
  }

  let event: Obj | null;
  try {
    event = obj(JSON.parse(payload));
  } catch {
    return fail(400, "bad_request");
  }
  const type = str(event?.type);
  const created = event?.created;
  const object = obj(obj(event?.data)?.object);
  if (!type || typeof created !== "number" || !Number.isFinite(created) || !object)
    return fail(400, "bad_request");

  try {
    switch (type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": // its status is final (e.g. "canceled"), which clears the badge
        return await applySubscription(deps, object, created);
      case "checkout.session.completed":
        return await linkCheckoutCustomer(deps, object);
      default:
        return received(true);
    }
  } catch (err) {
    if (err instanceof UnknownCustomerError) {
      // Not linked yet (or not ours): Stripe retries, see the note at the top.
      deps.warn("billing: subscription event for a customer we don't know yet; Stripe will retry");
      return fail(500, "unknown_customer");
    }
    deps.warn(`billing: webhook ${type} failed (${err instanceof Error ? err.name : "error"})`);
    return fail(500, "internal");
  }
}

async function applySubscription(
  deps: BillingDeps,
  sub: Obj,
  created: number,
): Promise<BillingResult> {
  const id = str(sub.id);
  const customer = ref(sub.customer);
  const status = str(sub.status);
  if (!id || !customer || !status) return fail(400, "bad_request");
  const item = obj(
    Array.isArray(obj(sub.items)?.data) ? (obj(sub.items)!.data as unknown[])[0] : null,
  );
  // Stripe API versions from 2025-03-31 moved current_period_end from the subscription onto each
  // subscription item. Read the subscription's own field when it's there, else the first item's.
  const periodEnd = iso(sub.current_period_end) ?? iso(item?.current_period_end);
  await deps.db.applySubscription({
    subscription: id,
    customer,
    status,
    price: str(obj(item?.price)?.id),
    periodEnd,
    cancelAtPeriodEnd: sub.cancel_at_period_end === true,
    eventAt: new Date(created * 1000).toISOString(),
  });
  return received();
}

/**
 * Links the checkout's customer to the person who started it (client_reference_id), only when that
 * person has no customer yet. It never replaces a link or moves another person's customer: those
 * can't be fixed by Stripe retrying, so they answer 200 with a warning for a person to look into.
 */
async function linkCheckoutCustomer(deps: BillingDeps, session: Obj): Promise<BillingResult> {
  const customer = ref(session.customer);
  const userId = str(session.client_reference_id);
  if (session.mode !== "subscription" || !customer || !userId || !UUID.test(userId))
    return received(true);

  const existing = await deps.db.customerFor(userId);
  if (existing === customer) return received();
  if (existing) {
    deps.warn(
      "billing: checkout finished with a different customer than the one linked; left as it was",
    );
    return received();
  }
  const owner = await deps.db.userForCustomer(customer);
  if (owner && owner !== userId) {
    deps.warn("billing: checkout finished with a customer linked to someone else; left as it was");
    return received();
  }
  try {
    await deps.db.setCustomer(userId, customer);
  } catch (err) {
    if (!(err instanceof CustomerConflictError)) throw err;
    deps.warn("billing: checkout customer was linked to someone else while saving; left as it was");
  }
  return received();
}
