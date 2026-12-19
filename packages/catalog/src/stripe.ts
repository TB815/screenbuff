// A small Stripe client for supporter memberships, plus the check that a webhook really came from
// Stripe. Server code only: the secret key comes from the STRIPE_SECRET_KEY secret and is never
// logged or put in errors (Stripe's own error messages can quote part of the key, so they're
// dropped; only Stripe's status and short error code are kept).

const API = "https://api.stripe.com/v1";
const DEFAULT_TIMEOUT_MS = 15_000;

export class StripeError extends Error {
  status: number;
  /** Stripe's error code or type (e.g. "card_declined", "api_error"), "timeout", "network" or "unknown". */
  code: string;
  constructor(status: number, code: string) {
    super(`Stripe ${status} (${code})`);
    this.name = "StripeError";
    this.status = status;
    this.code = code;
  }
}

export type StripeOptions = {
  secretKey: string;
  fetch?: typeof fetch;
  /** Gives up on one request after this many milliseconds (StripeError 504). Default 15000. */
  timeoutMs?: number;
};

export type Stripe = {
  /** A new Stripe customer for this person (their user id goes in the customer's metadata). */
  createCustomer(input: { userId: string }): Promise<{ id: string }>;
  /** A Stripe Checkout page for a monthly or yearly subscription. */
  createCheckoutSession(input: {
    customer: string;
    price: string;
    successUrl: string;
    cancelUrl: string;
    userId: string;
  }): Promise<{ url: string }>;
  /** A Stripe billing portal page, where a supporter changes their card or cancels. */
  createPortalSession(input: { customer: string; returnUrl: string }): Promise<{ url: string }>;
  /** Every subscription the customer has or had, whatever its status, as Stripe sends them. */
  listSubscriptions(input: { customer: string }): Promise<StripeObject[]>;
  /** Ends a subscription immediately; resolves to the subscription as it is afterwards. */
  cancelSubscription(input: { id: string }): Promise<StripeObject>;
  /** The customer's Checkout pages that could still be paid. */
  listOpenCheckoutSessions(input: { customer: string }): Promise<{ id: string }[]>;
  /** Closes a Checkout page so it can't be paid any more. Fails if it was just paid. */
  expireCheckoutSession(input: { id: string }): Promise<void>;
};

/** An object from Stripe: only the id is checked here. */
export type StripeObject = Record<string, unknown> & { id: string };

const SAFE_CODE = /^[a-z0-9_]{1,64}$/;

export function createStripe(options: StripeOptions): Stripe {
  const fetchFn = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request(
    method: "GET" | "POST" | "DELETE",
    path: string,
    form?: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<Record<string, unknown>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      let res: Response;
      try {
        res = await fetchFn(`${API}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${options.secretKey}`,
            ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
            ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
          },
          ...(form ? { body: new URLSearchParams(form).toString() } : {}),
          signal: controller.signal,
        });
      } catch {
        // The underlying error isn't kept: it could mention the request.
        throw controller.signal.aborted
          ? new StripeError(504, "timeout")
          : new StripeError(502, "network");
      }
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        if (controller.signal.aborted) throw new StripeError(504, "timeout");
      }
      const data =
        typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
      if (!res.ok) {
        const err =
          typeof data.error === "object" && data.error !== null
            ? (data.error as Record<string, unknown>)
            : {};
        const raw =
          typeof err.code === "string"
            ? err.code
            : typeof err.type === "string"
              ? err.type
              : "unknown";
        throw new StripeError(res.status, SAFE_CODE.test(raw) ? raw : "unknown");
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  function field(data: Record<string, unknown>, name: "id" | "url"): string {
    const v = data[name];
    if (typeof v !== "string" || v === "") throw new StripeError(502, "unexpected_response");
    return v;
  }

  const post = (path: string, form: Record<string, string>, idempotencyKey?: string) =>
    request("POST", path, form, idempotencyKey);

  /** Every item of a Stripe list, page by page. An unreadable answer is an error, never "no items". */
  async function listAll(path: string, params: Record<string, string>): Promise<StripeObject[]> {
    const items: StripeObject[] = [];
    for (;;) {
      const last = items.at(-1);
      const query = new URLSearchParams({
        ...params,
        limit: "100",
        ...(last ? { starting_after: last.id } : {}),
      });
      const page = await request("GET", `${path}?${query}`);
      if (!Array.isArray(page.data)) throw new StripeError(502, "unexpected_response");
      for (const item of page.data as (Record<string, unknown> | null)[]) {
        items.push({ ...item, id: field(item ?? {}, "id") });
      }
      if (page.has_more !== true || page.data.length === 0) return items;
    }
  }

  return {
    async listSubscriptions({ customer }) {
      return listAll("/subscriptions", { customer, status: "all" });
    },
    async cancelSubscription({ id }) {
      const data = await request("DELETE", `/subscriptions/${encodeURIComponent(id)}`);
      return { ...data, id: field(data, "id") };
    },
    async listOpenCheckoutSessions({ customer }) {
      const sessions = await listAll("/checkout/sessions", { customer, status: "open" });
      return sessions.map(({ id }) => ({ id }));
    },
    async expireCheckoutSession({ id }) {
      await post(`/checkout/sessions/${encodeURIComponent(id)}/expire`, {});
    },
    async createCustomer({ userId }) {
      // The same person asking twice within Stripe's 24-hour idempotency window (a double click, or a
      // retry after the database save failed) gets the same customer back instead of a second one.
      const data = await post(
        "/customers",
        { "metadata[user_id]": userId },
        `screenbuff-customer-${userId}`,
      );
      return { id: field(data, "id") };
    },
    async createCheckoutSession({ customer, price, successUrl, cancelUrl, userId }) {
      const data = await post("/checkout/sessions", {
        mode: "subscription",
        customer,
        "line_items[0][price]": price,
        "line_items[0][quantity]": "1",
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: userId,
        "metadata[user_id]": userId,
        "subscription_data[metadata][user_id]": userId,
      });
      return { url: field(data, "url") };
    },
    async createPortalSession({ customer, returnUrl }) {
      const data = await post("/billing_portal/sessions", { customer, return_url: returnUrl });
      return { url: field(data, "url") };
    },
  };
}

// ---------------------------------------------------------------- webhook signatures

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares two strings in time that doesn't depend on where they differ. */
function sameText(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/**
 * True when the Stripe-Signature header proves Stripe sent exactly this payload: the header's time
 * `t` is within `toleranceSeconds` of now (either way, so an old captured request can't be replayed)
 * and one of its `v1` signatures is the HMAC-SHA256 of `${t}.${payload}` with the webhook secret.
 * Several v1 entries appear while Stripe rolls the secret over; v0 entries are ignored.
 */
export async function verifyStripeSignature(
  payload: string,
  header: string,
  secret: string,
  nowSeconds: number,
  toleranceSeconds = 300,
): Promise<boolean> {
  if (!secret || !header) return false;
  let t: number | null = null;
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t" && /^\d{1,12}$/.test(v)) t = Number(v);
    else if (k === "v1" && v !== "") v1.push(v.toLowerCase());
  }
  if (t === null || v1.length === 0) return false;
  if (Math.abs(nowSeconds - t) > toleranceSeconds) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  let ok = false;
  for (const sig of v1) ok = sameText(expected, sig) || ok; // checks every entry, no early exit
  return ok;
}

/** Makes a Stripe-Signature header the way Stripe does. For tests and local checks only. */
export async function signStripePayload(
  payload: string,
  secret: string,
  timestampSeconds: number,
): Promise<string> {
  return `t=${timestampSeconds},v1=${await hmacHex(secret, `${timestampSeconds}.${payload}`)}`;
}
