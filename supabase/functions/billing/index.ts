// `billing` Edge Function: supporter memberships through Stripe (website only). verify_jwt is off
// (supabase/config.toml) because it is called two ways and checks each itself:
//   - by Stripe's webhook: any request with a Stripe-Signature header. The raw body is checked
//     against the STRIPE_WEBHOOK_SECRET secret before anything is read from it (400 if it doesn't
//     match, 503 if the secret isn't set).
//   - by the website (supabase-js functions.invoke) with a signed-in person's own token and a JSON
//     body { action: "checkout", plan: "monthly" | "yearly" } or { action: "portal" }, which answer
//     { url }, or { action: "cancel_all" } (before deleting an account), which answers { ok: true }.
//     Errors: { error: "sales_off" | "already_supporter" | "no_customer" | "bad_request" |
//     "unauthorized" | "stripe_unavailable" | "internal" }.
// Secrets (all optional, read on every request so a missing one never crashes the function):
// STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_MONTHLY, STRIPE_PRICE_YEARLY,
// SUPPORTER_SALES ("on" lets people check out) and SITE_URL (where Stripe sends people back;
// https://screenbuff.vercel.app by default). Logs never include keys, signatures, user or customer
// ids, or emails. The logic lives in packages/catalog/src/handlers/billing.ts.
import { createStripe, handleBillingRequest, type BillingDeps } from "@screenbuff/catalog";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CORS_HEADERS, env, json } from "../_shared/catalog-db.ts";
import { serviceClientFromEnv, userIdFromToken } from "../_shared/import-db.ts";
import { billingDb } from "../_shared/billing-db.ts";

const DEFAULT_SITE_URL = "https://screenbuff.vercel.app";

/** SITE_URL without a trailing slash, or the default when it isn't a web address. */
function siteUrl(): string {
  const raw = env("SITE_URL")?.trim();
  if (!raw || !/^https?:\/\/[^\s/]+/i.test(raw)) return DEFAULT_SITE_URL;
  return raw.replace(/\/+$/, "");
}

let client: SupabaseClient | null = null;
function sb(): SupabaseClient {
  client ??= serviceClientFromEnv();
  return client;
}

function deps(): BillingDeps {
  const secretKey = env("STRIPE_SECRET_KEY");
  return {
    db: billingDb(sb()),
    stripe: secretKey ? createStripe({ secretKey }) : null,
    webhookSecret: env("STRIPE_WEBHOOK_SECRET") ?? null,
    salesOn: env("SUPPORTER_SALES")?.trim().toLowerCase() === "on",
    prices: {
      monthly: env("STRIPE_PRICE_MONTHLY")?.trim(),
      yearly: env("STRIPE_PRICE_YEARLY")?.trim(),
    },
    siteUrl: siteUrl(),
    nowSeconds: () => Math.floor(Date.now() / 1000),
    warn: (message) => console.warn(message),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, CORS_HEADERS);

  try {
    // Read once, as text: the webhook signature covers the exact bytes Stripe sent.
    const payload = await req.text();

    const signature = req.headers.get("stripe-signature");
    if (signature !== null) {
      const result = await handleBillingRequest(deps(), { kind: "webhook", payload, signature });
      return json(result.body, result.status);
    }

    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const userId = token ? await userIdFromToken(sb(), token) : null;
    if (!userId) return json({ error: "unauthorized" }, 401, CORS_HEADERS);
    let body: unknown;
    try {
      body = JSON.parse(payload);
    } catch {
      return json({ error: "bad_request" }, 400, CORS_HEADERS);
    }
    const result = await handleBillingRequest(deps(), { kind: "user", userId, body });
    return json(result.body, result.status, CORS_HEADERS);
  } catch (err) {
    console.error(`billing: unexpected error (${err instanceof Error ? err.name : "error"})`);
    return json({ error: "internal" }, 500, CORS_HEADERS);
  }
});
