import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenbuffClient } from "./client";
import {
  billingErrorCopy,
  cancelAllMemberships,
  countryName,
  getSupporterCounts,
  getSupporterStats,
  hasBillingAccount,
  isStripeUrl,
  languageName,
  moreStatsView,
  offeredSupporterPlans,
  openBillingPortal,
  setEarlyAccess,
  startCheckout,
  SupportersOnlyError,
  supporterSalesOpen,
  supporterSettings,
  type SupporterStats,
} from "./supporter";

afterEach(() => vi.unstubAllGlobals());

const GENERIC = "Something went wrong. No charge was made by this step. Please try again.";

function rpcStub(data: unknown, error: { message: string } | null = null) {
  const rpc = vi.fn(async () => ({ data, error }));
  return { rpc, client: { rpc } as unknown as ScreenbuffClient };
}
function fnStub(result: { data: unknown; error: unknown }) {
  const invoke = vi.fn(async () => result);
  return { invoke, client: { functions: { invoke } } as unknown as ScreenbuffClient };
}
const refused = (status: number, body: string) =>
  fnStub({ data: null, error: new FunctionsHttpError(new Response(body, { status })) }).client;

describe("supporterSalesOpen", () => {
  const labelled = { monthly: { label: "Test label" }, yearly: { label: null } };
  it("needs the flag and a plan with a label", () => {
    expect(supporterSalesOpen("on", labelled)).toBe(true);
    for (const flag of [undefined, "", "off", "ON", "true"])
      expect(supporterSalesOpen(flag, labelled)).toBe(false);
    expect(supporterSalesOpen("on", { monthly: { label: null }, yearly: { label: null } })).toBe(
      false,
    );
  });
  it("is closed with the plans as shipped", () => {
    expect(supporterSalesOpen("on")).toBe(false);
    expect(offeredSupporterPlans()).toEqual([]);
  });
  it("offers only plans with a label", () => {
    expect(offeredSupporterPlans(labelled)).toEqual([
      { id: "monthly", name: "Monthly", label: "Test label" },
    ]);
    expect(
      offeredSupporterPlans({ monthly: { label: "A" }, yearly: { label: "B" } }).map((p) => p.name),
    ).toEqual(["Monthly", "Yearly"]);
  });
});

describe("isStripeUrl", () => {
  it("accepts only https pages on stripe.com", () => {
    expect(isStripeUrl("https://checkout.stripe.com/c/pay/cs_test_1#x")).toBe(true);
    expect(isStripeUrl("https://billing.stripe.com/p/session/1")).toBe(true);
    for (const bad of [
      "http://checkout.stripe.com/c",
      "https://checkout.stripe.com.evil.test/c",
      "https://notstripe.com/c",
      "https://evil.test/?checkout.stripe.com",
      "https://checkout.stripe.com@evil.test/",
      "https://user:pw@checkout.stripe.com/",
      "https://checkout.stripe.com:8443/",
      "https://billing.stripe.com.evil.test/",
      "https://billing.stripe.com.evil.test/?x=https://billing.stripe.com/",
      "https://billing.stripe.com:pw@evil.test/",
      "https://evil.test/@billing.stripe.com/",
      "https://evil.test#@billing.stripe.com/",
      "https://evil.test\\@billing.stripe.com/",
      "https://billing.stripe.com\\@evil.test/",
      "https://billing.stripe.com\t.evil.test/",
      "https://billing.stripe.com\n.evil.test/",
      "https://billing.stripe.com/p\nhttps://evil.test/",
      "https://billing.stripe.com%2eevil.test/",
      "https://.stripe.com/",
      "https:/billing.stripe.com/",
      "https://https://billing.stripe.com/",
      " https://billing.stripe.com/",
      "//billing.stripe.com/",
      "intent://billing.stripe.com/#Intent;end",
      "javascript:alert(1)",
      "/supporter",
      "",
    ])
      expect(isStripeUrl(bad), bad).toBe(false);
  });
  it("doesn't need URL, which phones only have in part", () => {
    vi.stubGlobal("URL", undefined);
    expect(isStripeUrl("https://billing.stripe.com/p/session/1?a=b")).toBe(true);
    expect(isStripeUrl("https://stripe.com")).toBe(true);
    expect(isStripeUrl("HTTPS://Billing.Stripe.com/p")).toBe(true);
    expect(isStripeUrl("https://billing.stripe.com.evil.test/")).toBe(false);
    expect(isStripeUrl("https://billing.stripe.com@evil.test/")).toBe(false);
  });
});

describe("supporterSettings", () => {
  const shown = (supporter: boolean, member: boolean, salesOpen: boolean) =>
    supporterSettings({ supporter, member, salesOpen });
  it("shows nothing to someone without a membership while sales are off", () => {
    expect(shown(false, false, false)).toBeNull();
  });
  it("offers joining only to non-supporters, and only while sales are on", () => {
    expect(shown(false, false, true)).toEqual({ earlyAccess: false, manage: false, join: true });
    expect(shown(true, true, true)).toEqual({ earlyAccess: true, manage: true, join: false });
  });
  it("always lets a supporter, or anyone with a billing account, manage it", () => {
    expect(shown(true, true, false)).toEqual({ earlyAccess: true, manage: true, join: false });
    expect(shown(false, true, false)).toEqual({ earlyAccess: false, manage: true, join: false });
    expect(shown(false, true, true)).toEqual({ earlyAccess: false, manage: true, join: true });
  });
});

describe("billing", () => {
  it("returns Stripe's page for checkout and the portal", async () => {
    const { invoke, client } = fnStub({ data: { url: "https://stripe.test/x" }, error: null });
    expect(await startCheckout(client, "yearly")).toEqual({ url: "https://stripe.test/x" });
    expect(await openBillingPortal(client)).toEqual({ url: "https://stripe.test/x" });
    expect(invoke.mock.calls).toEqual([
      ["billing", { body: { action: "checkout", plan: "yearly" } }],
      ["billing", { body: { action: "portal" } }],
    ]);
  });
  it.each([
    [503, "sales_off", "Supporter memberships open soon."],
    [
      409,
      "already_supporter",
      "You already have a membership or a payment in progress. Open Manage membership to see it.",
    ],
    [404, "no_customer", "You don't have a membership to manage."],
    [400, "bad_request", GENERIC],
    [401, "unauthorized", GENERIC],
    [502, "stripe_unavailable", GENERIC],
    [500, "internal", GENERIC],
  ] as const)("reads a %i %s answer", async (status, code, copy) => {
    const result = await startCheckout(refused(status, JSON.stringify({ error: code })), "monthly");
    expect(result).toEqual({ error: code });
    expect(billingErrorCopy(code)).toBe(copy);
  });
  it("treats an unreadable, unknown or missing answer as internal", async () => {
    const internal = { error: "internal" };
    expect(await openBillingPortal(refused(502, "<html>"))).toEqual(internal);
    expect(await openBillingPortal(refused(500, "null"))).toEqual(internal);
    expect(await openBillingPortal(refused(500, '{"error":"surprise"}'))).toEqual(internal);
    expect(await openBillingPortal(refused(500, '{"error":"toString"}'))).toEqual(internal);
    const offline = fnStub({ data: null, error: new FunctionsFetchError(new Error("offline")) });
    expect(await openBillingPortal(offline.client)).toEqual(internal);
    expect(await openBillingPortal(fnStub({ data: {}, error: null }).client)).toEqual(internal);
    const throws = {
      functions: { invoke: () => Promise.reject(new Error("boom")) },
    } as unknown as ScreenbuffClient;
    expect(await openBillingPortal(throws)).toEqual(internal);
  });
  it("cancels every membership", async () => {
    const { invoke, client } = fnStub({ data: { ok: true }, error: null });
    expect(await cancelAllMemberships(client)).toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith("billing", { body: { action: "cancel_all" } });
    expect(await cancelAllMemberships(refused(502, '{"error":"stripe_unavailable"}'))).toEqual({
      error: "stripe_unavailable",
    });
    expect(await cancelAllMemberships(fnStub({ data: null, error: null }).client)).toEqual({
      error: "internal",
    });
  });
});

describe("hasBillingAccount", () => {
  it("passes on the database's answer", async () => {
    const { rpc, client } = rpcStub(true);
    expect(await hasBillingAccount(client)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("has_billing_account");
    expect(await hasBillingAccount(rpcStub(false).client)).toBe(false);
  });
  it("is false, never an error, when it can't be looked up", async () => {
    expect(await hasBillingAccount(rpcStub(null, { message: "boom" }).client)).toBe(false);
    const throws = {
      rpc: () => Promise.reject(new Error("offline")),
    } as unknown as ScreenbuffClient;
    expect(await hasBillingAccount(throws)).toBe(false);
  });
});

const raw = {
  decades: [
    { decade: 1990, count: 4 },
    { decade: 2000, count: 9 },
    { decade: 2010, count: 4 },
  ],
  countries: [
    { code: "US", count: 8 },
    { code: "IS", count: 1 },
  ],
  languages: [{ code: "en", count: 9 }],
  rewatches: { count: 3, titles: [{ title_id: 5, name: "Heat", count: 2 }] },
  years: [
    { year: 2025, films: 3, shows: 1 },
    { year: 2026, films: 10, shows: 4 },
  ],
  vsEveryone: { mine: 3.84, everyone: 3.5, titles: 12 },
  weekdays: [1, 0, 0, 0, 2, 9, 4],
};

describe("supporter stats", () => {
  it("asks for all time or one year", async () => {
    const { rpc, client } = rpcStub(raw);
    const stats = await getSupporterStats(client);
    expect(stats).toEqual({
      ...raw,
      rewatches: { count: 3, titles: [{ titleId: 5, name: "Heat", count: 2 }] },
    });
    expect(rpc).toHaveBeenLastCalledWith("supporter_stats", {});
    await getSupporterStats(client, 2025);
    expect(rpc).toHaveBeenLastCalledWith("supporter_stats", { p_year: 2025 });
  });
  it("is null for someone who isn't a supporter, and throws other errors", async () => {
    expect(
      await getSupporterStats(rpcStub(null, { message: "supporters_only" }).client),
    ).toBeNull();
    const error = { message: "boom" };
    await expect(getSupporterStats(rpcStub(null, error).client)).rejects.toBe(error);
  });
  it("shapes the numbers for the More stats section", async () => {
    const stats = (await getSupporterStats(rpcStub(raw).client)) as SupporterStats;
    expect(moreStatsView(stats)).toEqual({
      decades: [
        { label: "2000s", value: 9 },
        { label: "1990s", value: 4 },
        { label: "2010s", value: 4 },
      ],
      countries: [
        { label: "US", value: 8 },
        { label: "Iceland", value: 1 },
      ],
      languages: [{ label: "English", value: 9 }],
      rewatches: { count: 3, titles: [{ name: "Heat", count: 2 }] },
      years: raw.years,
      vsEveryone: raw.vsEveryone,
      weekdays: raw.weekdays,
    });
  });
});

describe("country and language names", () => {
  it("reads well without 'the'", () => {
    expect(countryName("NL")).toBe("Netherlands");
    expect(countryName("GB")).toBe("UK");
    expect(languageName("cn")).toBe("Cantonese");
    expect(languageName("xx")).toBe("No language");
  });
  it("uses the device's names for the rest", () => {
    expect(countryName("IS")).toBe("Iceland");
    expect(languageName("is")).toBe("Icelandic");
  });
  it("falls back to the code when names are missing or the code is odd", () => {
    expect(countryName("not a code")).toBe("not a code");
    vi.stubGlobal("Intl", {});
    expect(countryName("IS")).toBe("IS");
    expect(languageName("is")).toBe("is");
    expect(countryName("FR")).toBe("France");
  });
});

describe("early access and staff totals", () => {
  it("saves the switch", async () => {
    const { rpc, client } = rpcStub(null);
    await setEarlyAccess(client, true);
    expect(rpc).toHaveBeenCalledWith("set_early_access", { p_on: true });
  });
  it("recognises supporters_only and throws the rest", async () => {
    await expect(
      setEarlyAccess(rpcStub(null, { message: "supporters_only" }).client, true),
    ).rejects.toBeInstanceOf(SupportersOnlyError);
    const error = { message: "boom" };
    await expect(setEarlyAccess(rpcStub(null, error).client, true)).rejects.toBe(error);
  });
  it("gets the totals", async () => {
    const { client } = rpcStub({ supporters: 4, ideas_under_review: 9 });
    expect(await getSupporterCounts(client)).toEqual({ supporters: 4, ideasUnderReview: 9 });
    const error = { message: "not_staff" };
    await expect(getSupporterCounts(rpcStub(null, error).client)).rejects.toBe(error);
  });
});
