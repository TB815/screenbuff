import { describe, expect, it, vi } from "vitest";
import { createStripe, signStripePayload, StripeError, verifyStripeSignature } from "./stripe.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const SECRET = "whsec_test";
const PAYLOAD = '{"id":"evt_1"}';
const T = 1700000000;
// Worked out separately with Node's crypto.createHmac("sha256", SECRET).update(`${T}.${PAYLOAD}`).
const KNOWN_V1 = "c89214b5b5da833daed6f0b8c5bb6bd58cea9022bd80ccc78230f3942d632925";

describe("verifyStripeSignature", () => {
  it("signature_valid: accepts Stripe's signature for this payload and secret", async () => {
    expect(await verifyStripeSignature(PAYLOAD, `t=${T},v1=${KNOWN_V1}`, SECRET, T + 10)).toBe(
      true,
    );
    expect(await signStripePayload(PAYLOAD, SECRET, T)).toBe(`t=${T},v1=${KNOWN_V1}`);
  });

  it("signature_wrong_secret: refuses a signature made with another secret, or a changed payload", async () => {
    const header = await signStripePayload(PAYLOAD, "whsec_other", T);
    expect(await verifyStripeSignature(PAYLOAD, header, SECRET, T)).toBe(false);
    expect(await verifyStripeSignature('{"id":"evt_2"}', `t=${T},v1=${KNOWN_V1}`, SECRET, T)).toBe(
      false,
    );
    expect(await verifyStripeSignature(PAYLOAD, `t=${T},v1=${KNOWN_V1}`, "", T)).toBe(false);
  });

  it("signature_too_old: refuses a timestamp outside the tolerance (replays), either way", async () => {
    const header = `t=${T},v1=${KNOWN_V1}`;
    expect(await verifyStripeSignature(PAYLOAD, header, SECRET, T + 300)).toBe(true);
    expect(await verifyStripeSignature(PAYLOAD, header, SECRET, T + 301)).toBe(false);
    expect(await verifyStripeSignature(PAYLOAD, header, SECRET, T - 301)).toBe(false);
    expect(await verifyStripeSignature(PAYLOAD, header, SECRET, T + 1000, 2000)).toBe(true);
  });

  it("signature_multiple_v1: accepts when any v1 matches (secret rollover), ignores v0", async () => {
    const other = "0".repeat(64);
    expect(
      await verifyStripeSignature(PAYLOAD, `t=${T},v1=${other},v1=${KNOWN_V1}`, SECRET, T),
    ).toBe(true);
    expect(
      await verifyStripeSignature(PAYLOAD, `t=${T}, v0=${KNOWN_V1}, v1=${other}`, SECRET, T),
    ).toBe(false);
    expect(await verifyStripeSignature(PAYLOAD, `t=${T},v0=${KNOWN_V1}`, SECRET, T)).toBe(false);
  });

  it("refuses malformed headers", async () => {
    for (const header of [
      "",
      "garbage",
      `v1=${KNOWN_V1}`,
      `t=abc,v1=${KNOWN_V1}`,
      `t=${T}`,
      `t=${T},v1=`,
    ]) {
      expect(await verifyStripeSignature(PAYLOAD, header, SECRET, T)).toBe(false);
    }
  });
});

describe("createStripe", () => {
  const setup = (response: Response | (() => Promise<Response>)) => {
    const fetchFn = vi.fn(typeof response === "function" ? response : async () => response);
    const stripe = createStripe({
      secretKey: "sk_test_SECRET123",
      fetch: fetchFn as unknown as typeof fetch,
    });
    const call = (i = 0) => {
      const [url, init] = fetchFn.mock.calls[i] as unknown as [string, RequestInit];
      return {
        url,
        init,
        headers: init.headers as Record<string, string>,
        form: new URLSearchParams(init.body as string),
      };
    };
    return { stripe, fetchFn, call };
  };

  it("creates a customer with the user id in metadata and a per-person idempotency key", async () => {
    const { stripe, call } = setup(json({ id: "cus_1", object: "customer" }));
    expect(await stripe.createCustomer({ userId: "u1" })).toEqual({ id: "cus_1" });
    const { url, init, headers, form } = call();
    expect(url).toBe("https://api.stripe.com/v1/customers");
    expect(init.method).toBe("POST");
    expect(headers.Authorization).toBe("Bearer sk_test_SECRET123");
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(headers["Idempotency-Key"]).toBe("screenbuff-customer-u1");
    expect(form.get("metadata[user_id]")).toBe("u1");
  });

  it("creates a subscription checkout session for the customer and price", async () => {
    const { stripe, call } = setup(json({ id: "cs_1", url: "https://checkout.stripe.com/c/cs_1" }));
    const result = await stripe.createCheckoutSession({
      customer: "cus_1",
      price: "price_m",
      successUrl: "https://site/supporter?checkout=done",
      cancelUrl: "https://site/supporter?checkout=cancelled",
      userId: "u1",
    });
    expect(result).toEqual({ url: "https://checkout.stripe.com/c/cs_1" });
    const { url, form } = call();
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(Object.fromEntries(form)).toEqual({
      mode: "subscription",
      customer: "cus_1",
      "line_items[0][price]": "price_m",
      "line_items[0][quantity]": "1",
      success_url: "https://site/supporter?checkout=done",
      cancel_url: "https://site/supporter?checkout=cancelled",
      client_reference_id: "u1",
      "metadata[user_id]": "u1",
      "subscription_data[metadata][user_id]": "u1",
    });
  });

  it("creates a billing portal session", async () => {
    const { stripe, call } = setup(json({ id: "bps_1", url: "https://billing.stripe.com/p/1" }));
    expect(
      await stripe.createPortalSession({ customer: "cus_1", returnUrl: "https://site/supporter" }),
    ).toEqual({
      url: "https://billing.stripe.com/p/1",
    });
    const { url, form } = call();
    expect(url).toBe("https://api.stripe.com/v1/billing_portal/sessions");
    expect(Object.fromEntries(form)).toEqual({
      customer: "cus_1",
      return_url: "https://site/supporter",
    });
  });

  it("lists a customer's subscriptions of every status, following pages", async () => {
    const pages = [
      { data: [{ id: "sub_1", status: "active" }], has_more: true },
      { data: [{ id: "sub_2", status: "canceled" }], has_more: false },
    ];
    const { stripe, call, fetchFn } = setup(async () => json(pages.shift()));
    expect(await stripe.listSubscriptions({ customer: "cus_1" })).toEqual([
      { id: "sub_1", status: "active" },
      { id: "sub_2", status: "canceled" },
    ]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const base = "https://api.stripe.com/v1/subscriptions?customer=cus_1&status=all&limit=100";
    expect(call(0).url).toBe(base);
    expect(call(0).init.method).toBe("GET");
    expect(call(0).init.body).toBeUndefined();
    expect(call(0).headers.Authorization).toBe("Bearer sk_test_SECRET123");
    expect(call(1).url).toBe(`${base}&starting_after=sub_1`);
  });

  it("an unreadable list is an error, never an empty list", async () => {
    for (const body of [{}, { data: null }, { data: [{ status: "active" }] }]) {
      const { stripe } = setup(json(body));
      const err = await stripe.listSubscriptions({ customer: "c" }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(StripeError);
    }
  });

  it("cancels a subscription now", async () => {
    const { stripe, call } = setup(json({ id: "sub_1", status: "canceled" }));
    expect(await stripe.cancelSubscription({ id: "sub_1" })).toEqual({
      id: "sub_1",
      status: "canceled",
    });
    expect(call().url).toBe("https://api.stripe.com/v1/subscriptions/sub_1");
    expect(call().init.method).toBe("DELETE");
  });

  it("lists and expires open checkout sessions", async () => {
    const list = setup(json({ data: [{ id: "cs_1", object: "checkout.session" }] }));
    expect(await list.stripe.listOpenCheckoutSessions({ customer: "cus_1" })).toEqual([
      { id: "cs_1" },
    ]);
    expect(list.call().url).toBe(
      "https://api.stripe.com/v1/checkout/sessions?customer=cus_1&status=open&limit=100",
    );
    const expire = setup(json({ id: "cs_1", status: "expired" }));
    await expire.stripe.expireCheckoutSession({ id: "cs_1" });
    expect(expire.call().url).toBe("https://api.stripe.com/v1/checkout/sessions/cs_1/expire");
    expect(expire.call().init.method).toBe("POST");
  });

  it("stripe_error_hides_key: errors carry Stripe's status and code, never the key or Stripe's message", async () => {
    const { stripe } = setup(
      json(
        {
          error: {
            type: "invalid_request_error",
            code: "api_key_expired",
            message: "Expired API Key provided: sk_test_SECRET123",
          },
        },
        401,
      ),
    );
    const err = await stripe.createCustomer({ userId: "u1" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StripeError);
    expect((err as StripeError).status).toBe(401);
    expect((err as StripeError).code).toBe("api_key_expired");
    const shown = `${String(err)} ${(err as Error).message} ${(err as Error).stack ?? ""} ${JSON.stringify(err)}`;
    expect(shown).not.toContain("SECRET123");
  });

  it("uses the error type when there's no code, and a safe word for odd codes", async () => {
    const a = setup(json({ error: { type: "api_error" } }, 500));
    expect(
      ((await a.stripe.createCustomer({ userId: "u" }).catch((e) => e)) as StripeError).code,
    ).toBe("api_error");
    const b = setup(json({ error: { code: "sk_test_SECRET123 <b>" } }, 400));
    expect(
      ((await b.stripe.createCustomer({ userId: "u" }).catch((e) => e)) as StripeError).code,
    ).toBe("unknown");
    const c = setup(new Response("not json", { status: 502 }));
    expect(
      ((await c.stripe.createCustomer({ userId: "u" }).catch((e) => e)) as StripeError).status,
    ).toBe(502);
  });

  it("treats a success without the expected field as an error", async () => {
    const { stripe } = setup(json({ id: "cs_1" }));
    const err = await stripe
      .createCheckoutSession({
        customer: "c",
        price: "p",
        successUrl: "s",
        cancelUrl: "x",
        userId: "u",
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StripeError);
    expect((err as StripeError).status).toBe(502);
  });

  it("turns network failures and timeouts into StripeError", async () => {
    const down = setup(async () => {
      throw new TypeError("fetch failed for sk_test_SECRET123");
    });
    const err = await down.stripe.createCustomer({ userId: "u" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StripeError);
    expect((err as StripeError).status).toBe(502);
    expect((err as Error).message).not.toContain("SECRET123");

    const fetchFn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          ),
        ),
    );
    const slow = createStripe({
      secretKey: "k",
      fetch: fetchFn as unknown as typeof fetch,
      timeoutMs: 5,
    });
    const late = await slow.createCustomer({ userId: "u" }).catch((e: unknown) => e);
    expect(late).toBeInstanceOf(StripeError);
    expect((late as StripeError).status).toBe(504);
  });
});
