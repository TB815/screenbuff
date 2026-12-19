import { SUPPORTER_PLANS, type SupporterPlanId, type SupporterPlans } from "@screenbuff/config";
import type { ScreenbuffClient } from "./client";
import { COUNTRY_NAMES, LANGUAGE_NAMES } from "./recs-names";

// ---------------------------------------------------------------- plans and sales

const PLAN_NAMES: readonly { id: SupporterPlanId; name: string }[] = [
  { id: "monthly", name: "Monthly" },
  { id: "yearly", name: "Yearly" },
];

/** The plans people can pick: only those with a price label to show. */
export function offeredSupporterPlans(
  plans: SupporterPlans = SUPPORTER_PLANS,
): { id: SupporterPlanId; name: string; label: string }[] {
  return PLAN_NAMES.flatMap(({ id, name }) => {
    const { label } = plans[id];
    return label ? [{ id, name, label }] : [];
  });
}

/** Whether to offer memberships: the app's setting is exactly "on" and a plan has a label. */
export function supporterSalesOpen(
  flag: string | undefined,
  plans: SupporterPlans = SUPPORTER_PLANS,
): boolean {
  return flag === "on" && offeredSupporterPlans(plans).length > 0;
}

/**
 * What the Supporter part of Settings shows, or null to leave it out. `member`: a supporter, or has a
 * billing account (hasBillingAccount), so there may be a membership to manage whatever the flag says.
 */
export function supporterSettings(person: {
  supporter: boolean;
  member: boolean;
  /** Whether memberships are on sale (supporterSalesOpen). */
  salesOpen: boolean;
}): { earlyAccess: boolean; manage: boolean; join: boolean } | null {
  const { supporter, member, salesOpen } = person;
  if (!member && !salesOpen) return null;
  return { earlyAccess: supporter, manage: member, join: !supporter && salesOpen };
}

// ---------------------------------------------------------------- billing (the `billing` function)

// The codes the function answers with. "internal" also covers no connection and unreadable answers.
const BILLING_ERRORS = [
  "sales_off",
  "already_supporter",
  "no_customer",
  "bad_request",
  "unauthorized",
  "stripe_unavailable",
  "internal",
] as const;
export type BillingError = (typeof BILLING_ERRORS)[number];
export type BillingPage = { url: string } | { error: BillingError };

export function billingErrorCopy(error: BillingError): string {
  if (error === "sales_off") return "Supporter memberships open soon.";
  // Also what someone with an unfinished first payment gets, so it mentions both.
  if (error === "already_supporter") {
    return "You already have a membership or a payment in progress. Open Manage membership to see it.";
  }
  if (error === "no_customer") return "You don't have a membership to manage.";
  return "Something went wrong. No charge was made by this step. Please try again.";
}

/** The code in a refused answer's JSON body (supabase-js keeps the Response in `context`). */
async function billingErrorFrom(error: unknown): Promise<BillingError> {
  try {
    const body: unknown = await (error as { context: Response }).context.json();
    const code = (body as { error?: unknown } | null)?.error;
    return BILLING_ERRORS.find((known) => known === code) ?? "internal";
  } catch {
    return "internal";
  }
}

type BillingBody = { action: "checkout" | "portal" | "cancel_all"; plan?: SupporterPlanId };

async function callBilling(
  client: ScreenbuffClient,
  body: BillingBody,
): Promise<{ data: unknown } | { error: BillingError }> {
  try {
    const { data, error } = await client.functions.invoke("billing", { body });
    return error ? { error: await billingErrorFrom(error) } : { data };
  } catch {
    return { error: "internal" };
  }
}

async function billingPage(client: ScreenbuffClient, body: BillingBody): Promise<BillingPage> {
  const result = await callBilling(client, body);
  if ("error" in result) return result;
  const url = (result.data as { url?: unknown } | null)?.url;
  return typeof url === "string" && url ? { url } : { error: "internal" };
}

/**
 * Whether an address is really Stripe's (https, on stripe.com). Check before sending people there.
 * The whole address is matched, not parsed with URL: the phone app's URL is incomplete, and browsers
 * and phones read odd addresses differently. Between "https://" and the first / ? or # only a plain
 * host name is allowed, so no user name, port, backslash or lookalike ending gets through.
 */
export function isStripeUrl(address: string): boolean {
  return /^https:\/\/(?:[a-z0-9-]+\.)*stripe\.com(?:[/?#][^\s\\]*)?$/i.test(address);
}

/** Stripe's payment page for a plan. Never throws; show billingErrorCopy for an error. */
export function startCheckout(
  client: ScreenbuffClient,
  plan: SupporterPlanId,
): Promise<BillingPage> {
  return billingPage(client, { action: "checkout", plan });
}

/** Stripe's page for changing the card, switching plans or cancelling. Never throws. */
export function openBillingPortal(client: ScreenbuffClient): Promise<BillingPage> {
  return billingPage(client, { action: "portal" });
}

/**
 * Ends every membership this person has, right away. Call it before deleteMyAccount, which is
 * refused while one is running. Fine for people who never had one. Never throws: check for `error`.
 */
export async function cancelAllMemberships(
  client: ScreenbuffClient,
): Promise<{ ok: true } | { error: BillingError }> {
  const result = await callBilling(client, { action: "cancel_all" });
  if ("error" in result) return result;
  return (result.data as { ok?: unknown } | null)?.ok === true
    ? { ok: true }
    : { error: "internal" };
}

/**
 * Whether you have a billing account, even if you aren't a supporter (an unpaid or paused
 * membership). Show "Manage membership" to supporters and to anyone this is true for. Never throws:
 * false when it can't be looked up, so always check the supporter flag as well.
 */
export async function hasBillingAccount(client: ScreenbuffClient): Promise<boolean> {
  try {
    const { data } = await client.rpc("has_billing_account");
    return data === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- More stats

export type SupporterStats = {
  /** Logged titles by release decade (1990), oldest first. */
  decades: { decade: number; count: number }[];
  /** Codes, most logged first, up to 10. */
  countries: { code: string; count: number }[];
  languages: { code: string; count: number }[];
  rewatches: { count: number; titles: { titleId: number; name: string; count: number }[] };
  /** Oldest first. */
  years: { year: number; films: number; shows: number }[];
  /** Average ratings on titles someone else rated too; null when there are none. */
  vsEveryone: { mine: number | null; everyone: number | null; titles: number };
  /** Seven counts, Monday first. */
  weekdays: number[];
};

type RawStats = Omit<SupporterStats, "rewatches"> & {
  rewatches: { count: number; titles: { title_id: number; name: string; count: number }[] };
};

/** Your own extra stats, for all time or one year. Null when you aren't a supporter. */
export async function getSupporterStats(
  client: ScreenbuffClient,
  year?: number,
): Promise<SupporterStats | null> {
  const { data, error } = await client.rpc(
    "supporter_stats",
    year === undefined ? {} : { p_year: year },
  );
  if (error) {
    if (error.message.includes("supporters_only")) return null;
    throw error;
  }
  const raw = data as unknown as RawStats;
  return {
    ...raw,
    rewatches: {
      count: raw.rewatches.count,
      titles: raw.rewatches.titles.map((t) => ({
        titleId: t.title_id,
        name: t.name,
        count: t.count,
      })),
    },
  };
}

// Our own short names come first, so the website's server, browsers and phones all agree.
function codeName(
  names: Record<string, string>,
  type: "region" | "language",
  code: string,
): string {
  const ours = names[code];
  if (ours) return ours.replace(/^the /, "");
  try {
    // Phones may not have Intl.DisplayNames, and it refuses codes it can't read.
    return new Intl.DisplayNames(["en"], { type }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "KR" → "South Korea", "GB" → "UK". The code itself when there's no name for it. */
export function countryName(code: string): string {
  return codeName(COUNTRY_NAMES, "region", code);
}

/** "ko" → "Korean". TMDB uses "xx" for films without words. */
export function languageName(code: string): string {
  return code === "xx" ? "No language" : codeName(LANGUAGE_NAMES, "language", code);
}

/** Everything the More stats section draws (shape-compatible with MoreStatsData in @screenbuff/ui). */
export function moreStatsView(stats: SupporterStats) {
  return {
    // Favorites first; decades with the same count stay oldest first.
    decades: [...stats.decades]
      .sort((a, b) => b.count - a.count)
      .map((d) => ({ label: `${d.decade}s`, value: d.count })),
    countries: stats.countries.map((c) => ({ label: countryName(c.code), value: c.count })),
    languages: stats.languages.map((l) => ({ label: languageName(l.code), value: l.count })),
    rewatches: {
      count: stats.rewatches.count,
      titles: stats.rewatches.titles.map((t) => ({ name: t.name, count: t.count })),
    },
    years: stats.years,
    vsEveryone: stats.vsEveryone,
    weekdays: stats.weekdays,
  };
}

// ---------------------------------------------------------------- early access and staff totals

/** Only supporters can turn early access on. */
export class SupportersOnlyError extends Error {
  constructor() {
    super("supporters_only");
    this.name = "SupportersOnlyError";
  }
}

export async function setEarlyAccess(client: ScreenbuffClient, on: boolean): Promise<void> {
  const { error } = await client.rpc("set_early_access", { p_on: on });
  if (!error) return;
  throw error.message.includes("supporters_only") ? new SupportersOnlyError() : error;
}

/** Staff only. Totals for the Moderation area. */
export async function getSupporterCounts(
  client: ScreenbuffClient,
): Promise<{ supporters: number; ideasUnderReview: number }> {
  const { data, error } = await client.rpc("supporter_counts");
  if (error) throw error;
  const counts = data as unknown as { supporters: number; ideas_under_review: number };
  return { supporters: counts.supporters, ideasUnderReview: counts.ideas_under_review };
}
