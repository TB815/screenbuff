import { describe, expect, it, vi } from "vitest";
import { signStripePayload, StripeError, type Stripe } from "../stripe.ts";
import { handleBillingRequest, type BillingDeps } from "./billing.ts";
import { fakeBillingDb } from "./fakes.ts";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const WHSEC = "whsec_test";
const NOW = 1_800_000_000; // seconds

function fakeStripe(overrides: Partial<Stripe> = {}): Stripe {
  return {
    createCustomer: vi.fn<Stripe["createCustomer"]>(async () => ({ id: "cus_new" })),
    createCheckoutSession: vi.fn<Stripe["createCheckoutSession"]>(async () => ({
      url: "https://checkout.example/s",
    })),
    createPortalSession: vi.fn<Stripe["createPortalSession"]>(async () => ({
      url: "https://portal.example/p",
    })),
    ...overrides,
  };
}

function setup(
  opts: {
    deps?: Partial<BillingDeps>;
    customers?: Record<string, string>;
    db?: Parameters<typeof fakeBillingDb>[0];
  } = {},
) {
  const db = fakeBillingDb({ customers: opts.customers, ...opts.db });
  const stripe = fakeStripe();
  const warn = vi.fn();
  const deps: BillingDeps = {
    db,
    stripe,
    webhookSecret: WHSEC,
    salesOn: true,
    prices: { monthly: "price_m", yearly: "price_y" },
    siteUrl: "https://site.example",
    nowSeconds: () => NOW,
    warn,
    ...opts.deps,
  };
  return { db, stripe, warn, deps };
}

const subscription = (over: Record<string, unknown> = {}) => ({
  id: "sub_1",
  object: "subscription",
  customer: "cus_1",
  status: "active",
  cancel_at_period_end: false,
  current_period_end: NOW + 30 * 86400,
  items: { data: [{ price: { id: "price_m" }, current_period_end: NOW + 99 }] },
  ...over,
});

async function webhook(
  deps: BillingDeps,
  type: string,
  object: unknown,
  opts: { secret?: string; t?: number; created?: number } = {},
) {
  const payload = JSON.stringify({
    id: "evt_1",
    type,
    created: opts.created ?? NOW - 5,
    data: { object },
  });
  const signature = await signStripePayload(payload, opts.secret ?? WHSEC, opts.t ?? NOW);
  return handleBillingRequest(deps, { kind: "webhook", payload, signature });
}

const user = (deps: BillingDeps, body: unknown, userId: string | null = U1) =>
  handleBillingRequest(deps, { kind: "user", userId, body });

describe("billing: checkout and portal", () => {
  it("sales_off_refuses_checkout: switch off, price missing, or no Stripe key means no session", async () => {
    const cases: [Partial<BillingDeps>, string][] = [
      [{ salesOn: false }, "monthly"],
      [{ prices: { monthly: "price_m" } }, "yearly"], // switch on, that plan's price missing
      [{ prices: {} }, "monthly"],
      [{ stripe: null }, "monthly"],
    ];
    for (const [over, plan] of cases) {
      const { deps, stripe, db } = setup({ deps: over });
      const res = await user(deps, { action: "checkout", plan });
      expect(res).toEqual({ status: 503, body: { error: "sales_off" } });
      if (deps.stripe) {
        expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
        expect(stripe.createCustomer).not.toHaveBeenCalled();
      }
      expect(db.setCustomer).not.toHaveBeenCalled();
    }
  });

  it("checkout_creates_customer_once: makes and saves a customer the first time, reuses it after", async () => {
    const { deps, stripe, db } = setup();
    const first = await user(deps, { action: "checkout", plan: "yearly" });
    expect(first).toEqual({ status: 200, body: { url: "https://checkout.example/s" } });
    const second = await user(deps, { action: "checkout", plan: "monthly" });
    expect(second.status).toBe(200);
    expect(stripe.createCustomer).toHaveBeenCalledTimes(1);
    expect(stripe.createCustomer).toHaveBeenCalledWith({ userId: U1 });
    expect(db.setCustomer).toHaveBeenCalledTimes(1);
    expect(db.setCustomer).toHaveBeenCalledWith(U1, "cus_new");
    expect(stripe.createCheckoutSession).toHaveBeenNthCalledWith(1, {
      customer: "cus_new",
      price: "price_y",
      successUrl: "https://site.example/supporter?checkout=done",
      cancelUrl: "https://site.example/supporter?checkout=cancelled",
      userId: U1,
    });
    expect(stripe.createCheckoutSession).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ price: "price_m" }),
    );
  });

  it("refuses bad bodies and missing sign-in", async () => {
    const { deps, stripe } = setup();
    for (const body of [
      null,
      "x",
      {},
      { action: "checkout" },
      { action: "checkout", plan: "weekly" },
      { action: "refund" },
    ]) {
      expect(await user(deps, body)).toEqual({ status: 400, body: { error: "bad_request" } });
    }
    expect(await user(deps, { action: "portal" }, null)).toEqual({
      status: 401,
      body: { error: "unauthorized" },
    });
    expect(stripe.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("answers stripe_unavailable when Stripe fails", async () => {
    const { deps, stripe } = setup({ customers: { cus_1: U1 } });
    vi.mocked(stripe.createCheckoutSession).mockRejectedValueOnce(
      new StripeError(500, "api_error"),
    );
    expect(await user(deps, { action: "checkout", plan: "monthly" })).toEqual({
      status: 502,
      body: { error: "stripe_unavailable" },
    });
  });

  it("portal_without_customer: no_customer, and no Stripe call", async () => {
    const { deps, stripe } = setup();
    expect(await user(deps, { action: "portal" })).toEqual({
      status: 404,
      body: { error: "no_customer" },
    });
    expect(stripe.createPortalSession).not.toHaveBeenCalled();
  });

  it("portal works for a customer even with sales off (so supporters can always cancel)", async () => {
    const { deps, stripe } = setup({
      customers: { cus_1: U1 },
      deps: { salesOn: false, prices: {} },
    });
    expect(await user(deps, { action: "portal" })).toEqual({
      status: 200,
      body: { url: "https://portal.example/p" },
    });
    expect(stripe.createPortalSession).toHaveBeenCalledWith({
      customer: "cus_1",
      returnUrl: "https://site.example/supporter",
    });
    const noKey = setup({ customers: { cus_1: U1 }, deps: { stripe: null } });
    expect(await user(noKey.deps, { action: "portal" })).toEqual({
      status: 503,
      body: { error: "stripe_unavailable" },
    });
  });
});

describe("billing: webhook", () => {
  it("webhook_applies_subscription: passes status, price, period end, cancel flag and event time through", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    const res = await webhook(
      deps,
      "customer.subscription.updated",
      subscription({ status: "past_due", cancel_at_period_end: true }),
    );
    expect(res).toEqual({ status: 200, body: { received: true } });
    expect(db.applySubscription).toHaveBeenCalledWith({
      subscription: "sub_1",
      customer: "cus_1",
      status: "past_due",
      price: "price_m",
      periodEnd: new Date((NOW + 30 * 86400) * 1000).toISOString(),
      cancelAtPeriodEnd: true,
      eventAt: new Date((NOW - 5) * 1000).toISOString(),
    });
  });

  it("reads the period end from the subscription item on newer Stripe API versions", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    await webhook(
      deps,
      "customer.subscription.created",
      subscription({ current_period_end: undefined }),
    );
    expect(db.applySubscription).toHaveBeenCalledWith(
      expect.objectContaining({
        periodEnd: new Date((NOW + 99) * 1000).toISOString(),
        status: "active",
      }),
    );
  });

  it("a deleted subscription is applied with its final status, so the badge clears", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    const res = await webhook(
      deps,
      "customer.subscription.deleted",
      subscription({ status: "canceled", customer: { id: "cus_1" } }),
    );
    expect(res.status).toBe(200);
    expect(db.applySubscription).toHaveBeenCalledWith(
      expect.objectContaining({ status: "canceled", customer: "cus_1" }),
    );
    expect(db.supporter(U1)).toBe(false);
  });

  it("webhook_forged_rejected: wrong secret, old timestamp or garbage header changes nothing", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    const forged = await webhook(deps, "customer.subscription.updated", subscription(), {
      secret: "whsec_attacker",
    });
    expect(forged).toEqual({ status: 400, body: { error: "bad_signature" } });
    const replayed = await webhook(deps, "customer.subscription.updated", subscription(), {
      t: NOW - 3600,
    });
    expect(replayed.status).toBe(400);
    const garbage = await handleBillingRequest(deps, {
      kind: "webhook",
      payload: "{}",
      signature: "t=1,v1=abc",
    });
    expect(garbage.status).toBe(400);
    expect(db.applySubscription).not.toHaveBeenCalled();
    expect(db.setCustomer).not.toHaveBeenCalled();
    expect(db.customerFor).not.toHaveBeenCalled();
    expect(db.userForCustomer).not.toHaveBeenCalled();
  });

  it("without a webhook secret nothing is trusted", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 }, deps: { webhookSecret: null } });
    const res = await webhook(deps, "customer.subscription.updated", subscription());
    expect(res).toEqual({ status: 503, body: { error: "sales_off" } });
    expect(db.applySubscription).not.toHaveBeenCalled();
  });

  it("webhook_unknown_type_ignored: 200 and no DB call", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    const res = await webhook(deps, "invoice.paid", { id: "in_1" });
    expect(res).toEqual({ status: 200, body: { received: true, ignored: true } });
    expect(db.applySubscription).not.toHaveBeenCalled();
    expect(db.setCustomer).not.toHaveBeenCalled();
  });

  it("a subscription for a customer we don't know yet answers 500 so Stripe retries later", async () => {
    const { deps, db } = setup();
    const res = await webhook(
      deps,
      "customer.subscription.created",
      subscription({ customer: "cus_unknown" }),
    );
    expect(res).toEqual({ status: 500, body: { error: "unknown_customer" } });
    expect(db.supporter(U1)).toBe(false);
    // Once checkout.session.completed links the customer, Stripe's retry goes through.
    await webhook(deps, "checkout.session.completed", {
      mode: "subscription",
      customer: "cus_unknown",
      client_reference_id: U1,
    });
    expect(
      (
        await webhook(
          deps,
          "customer.subscription.created",
          subscription({ customer: "cus_unknown" }),
        )
      ).status,
    ).toBe(200);
    expect(db.supporter(U1)).toBe(true);
  });

  it("refuses signed events that are malformed", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    expect(
      (await webhook(deps, "customer.subscription.updated", subscription({ id: 5 }))).status,
    ).toBe(400);
    expect(
      (await webhook(deps, "customer.subscription.updated", subscription({ status: undefined })))
        .status,
    ).toBe(400);
    const payload = "not json";
    const signature = await signStripePayload(payload, WHSEC, NOW);
    expect((await handleBillingRequest(deps, { kind: "webhook", payload, signature })).status).toBe(
      400,
    );
    const noCreated = JSON.stringify({
      type: "customer.subscription.updated",
      data: { object: subscription() },
    });
    const sig2 = await signStripePayload(noCreated, WHSEC, NOW);
    expect(
      (await handleBillingRequest(deps, { kind: "webhook", payload: noCreated, signature: sig2 }))
        .status,
    ).toBe(400);
    expect(db.applySubscription).not.toHaveBeenCalled();
  });

  it("checkout.session.completed links the customer only when the person has none", async () => {
    const { deps, db } = setup();
    const done = (customer: unknown, ref: unknown) =>
      webhook(deps, "checkout.session.completed", {
        mode: "subscription",
        customer,
        client_reference_id: ref,
      });

    expect((await done("cus_a", U1)).status).toBe(200);
    expect(db.setCustomer).toHaveBeenCalledWith(U1, "cus_a");
    // Same link again: nothing to do.
    expect((await done("cus_a", U1)).status).toBe(200);
    expect(db.setCustomer).toHaveBeenCalledTimes(1);
  });

  it("checkout.session.completed never overwrites a link and never moves another person's customer", async () => {
    const { deps, db, warn } = setup({ customers: { cus_a: U1, cus_b: U2 } });
    const done = (customer: unknown, ref: unknown) =>
      webhook(deps, "checkout.session.completed", {
        mode: "subscription",
        customer,
        client_reference_id: ref,
      });

    // U1 already has cus_a: a different customer for U1 is not saved (a retry can't fix it: 200).
    expect(await done("cus_x", U1)).toEqual({ status: 200, body: { received: true } });
    // cus_b belongs to U2: it is not given to a third person.
    const U3 = "33333333-3333-4333-8333-333333333333";
    expect((await done("cus_b", U3)).status).toBe(200);
    expect(db.setCustomer).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
    for (const [msg] of warn.mock.calls) {
      expect(String(msg)).not.toMatch(/cus_|1111|2222|3333/);
    }
  });

  it("checkout.session.completed with a link conflict at save time is a warning, not a retry", async () => {
    const { deps, db, warn } = setup({ db: { conflictOnSet: true } });
    const res = await webhook(deps, "checkout.session.completed", {
      mode: "subscription",
      customer: "cus_a",
      client_reference_id: U1,
    });
    expect(res.status).toBe(200);
    expect(db.setCustomer).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("checkout.session.completed without a usable person or customer is ignored", async () => {
    const { deps, db } = setup();
    for (const object of [
      { mode: "subscription", customer: "cus_a", client_reference_id: null },
      { mode: "subscription", customer: "cus_a", client_reference_id: "not-a-uuid" },
      { mode: "subscription", customer: null, client_reference_id: U1 },
      { mode: "payment", customer: "cus_a", client_reference_id: U1 },
    ]) {
      expect((await webhook(deps, "checkout.session.completed", object)).status).toBe(200);
    }
    expect(db.setCustomer).not.toHaveBeenCalled();
  });

  it("a database failure answers 500 so Stripe retries", async () => {
    const { deps, db } = setup({ customers: { cus_1: U1 } });
    vi.mocked(db.applySubscription).mockRejectedValueOnce(new Error("connection reset"));
    expect(await webhook(deps, "customer.subscription.updated", subscription())).toEqual({
      status: 500,
      body: { error: "internal" },
    });
  });
});
