// Supporter memberships on the website. The local stack has no Stripe settings and no prices, so
// these cover "sales are off", what a supporter has, and that deleting an account never leaves a
// membership running. Buying itself is covered by unit tests (lib/supporter.test.ts).
import { expect, test, type Page } from "@playwright/test";
import {
  AMELIE_TMDB,
  apiAs,
  deleteLog,
  logTitle,
  must,
  SEED_LAPSED,
  SEED_SUPPORTER,
  seedWindow,
  titleId,
} from "./api";
import { AMELIE, cleanUpAccounts, openProfile, random, waitForApp } from "./helpers";

const { userOn, otherUser } = cleanUpAccounts();

test("supporter_page_sales_off", async ({ page }) => {
  await page.goto("/supporter");
  await waitForApp(page);
  await expect(page).toHaveTitle("Become a supporter · Screenbuff");
  await expect(page.getByRole("heading", { name: "Become a supporter" })).toBeVisible();
  await expect(page.getByRole("list", { name: "What supporters get" })).toBeVisible();
  await expect(page.getByText("No ads, ever.")).toBeVisible();
  await expect(page.getByText("Supporter memberships open soon.")).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("button")).toHaveCount(0);

  await page.goto("/supporter?checkout=cancelled");
  await expect(page.getByText("No charge was made.")).toBeVisible();

  // Back from paying, before Stripe has told us: thanks, but no claim that the badge is there.
  await userOn(page);
  await page.goto("/supporter?checkout=done");
  await waitForApp(page);
  await expect(page.getByText("Thanks for supporting Screenbuff!")).toBeVisible();
  await expect(page.getByText(/Your badge shows up once/)).toBeVisible();
  await expect(page.getByText("Supporter", { exact: true })).toHaveCount(0);

  // With sales off, Settings doesn't mention memberships to someone who has none.
  await page.goto("/settings/account");
  await waitForApp(page);
  await expect(page.getByRole("link", { name: "Become a supporter" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Manage membership" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Try new features early" })).toHaveCount(0);
});

test("supporter_badge_and_stats", async ({ page, browser }) => {
  const badge = (on: Page) => on.getByText("Supporter", { exact: true });
  const { username } = SEED_SUPPORTER;
  const supporter = await seedWindow(browser, SEED_SUPPORTER.email);
  const mine = supporter.page;
  const db = await apiAs(supporter.context);
  const text = `Worth every minute ${random()}`;
  const logId = await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: text,
  });
  try {
    must(await db.rpc("post_comment", { p_log_id: logId, p_list_id: null, p_body: "Me again." }));

    // The badge on the profile, and More stats on your own Stats tab, following the year.
    await openProfile(mine, username);
    // Once in the header, once on the review.
    await expect(badge(mine)).toHaveCount(2);
    await openProfile(mine, username, "stats");
    const more = mine.getByRole("region", { name: "More stats" });
    await expect(more.getByRole("heading", { name: "Busiest day" })).toBeVisible();
    // The seeded rewatch, and the log above: they had already seen it.
    await expect(more.getByText("2 rewatches", { exact: true })).toBeVisible();
    await mine.goto(`/u/${username}?tab=stats&year=2001`);
    await waitForApp(mine);
    await expect(mine.getByRole("tab", { name: "Stats" })).toBeVisible();
    await expect(more).toHaveCount(0);

    // Someone else sees the badge everywhere the name is, but not the extra stats.
    const me = await userOn(page);
    await openProfile(page, username, "stats");
    await expect(badge(page)).toHaveCount(1);
    await expect(page.getByRole("region", { name: "More stats" })).toHaveCount(0);
    await page.goto(AMELIE);
    await waitForApp(page);
    const review = page.getByRole("article").filter({ hasText: text });
    await expect(badge(page)).toHaveCount(1);
    await expect(review.getByText("Supporter", { exact: true })).toBeVisible();
    await page.goto(`/review/${logId}`);
    // Once on the review, once on the comment.
    await expect(badge(page)).toHaveCount(2);
    must(await (await apiAs(page.context())).rpc("follow_user", { p_username: username }));
    await page.goto("/home");
    const activity = page
      .getByRole("region", { name: "From people you follow" })
      .getByRole("article")
      .filter({ hasText: text });
    await expect(activity.getByText("Supporter", { exact: true })).toBeVisible();
    await openProfile(page, me.username);
    await expect(badge(page)).toHaveCount(0);

    // Early access saves.
    await mine.goto("/settings/account");
    await waitForApp(mine);
    const early = mine.getByRole("switch", { name: "Try new features early" });
    const before = await early.getAttribute("aria-checked");
    const after = before === "true" ? "false" : "true";
    await early.click();
    await expect(early).toHaveAttribute("aria-checked", after);
    await expect(early).not.toHaveAttribute("aria-disabled", "true");
    await mine.reload();
    await waitForApp(mine);
    await expect(early).toHaveAttribute("aria-checked", after);
    await early.click();
    await expect(early).toHaveAttribute("aria-checked", before ?? "false");
    await expect(early).not.toHaveAttribute("aria-disabled", "true");

    // Manage membership, with sales off too. Only an address on stripe.com is followed.
    await mine.getByRole("link", { name: "Manage membership" }).click();
    await expect(mine).toHaveURL(/\/supporter$/);
    const manage = mine.getByRole("button", { name: "Manage membership" });
    let url = "https://billing.stripe.com.evil.test/p/session";
    await mine.route("**/functions/v1/billing", (route) => route.fulfill({ json: { url } }));
    await manage.click();
    await expect(mine.getByRole("alert").filter({ hasText: "Something went wrong" })).toBeVisible();
    await expect(mine).toHaveURL(/\/supporter$/);
    url = "https://billing.stripe.com/p/session/test";
    await mine.route("https://billing.stripe.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<h1>Stripe stand-in</h1>" }),
    );
    await manage.click();
    await expect(mine.getByRole("heading", { name: "Stripe stand-in" })).toBeVisible();
  } finally {
    await deleteLog(db, logId);
    await supporter.context.close();
  }
});

/** Opens the confirmation and answers billing and the deletion itself, noting what was asked. */
async function confirmDeletion(page: Page, billing: { status: number; json: object }) {
  const asked: string[] = [];
  await page.route("**/functions/v1/billing", (route) => {
    if (route.request().method() === "OPTIONS") return route.continue();
    asked.push((route.request().postDataJSON() as { action: string }).action);
    return route.fulfill(billing);
  });
  // Never really deletes the account.
  await page.route("**/rest/v1/rpc/delete_my_account", (route) => {
    if (route.request().method() === "OPTIONS") return route.continue();
    asked.push("delete");
    return route.fulfill({ status: 500, json: { message: "stopped by the test" } });
  });
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("button", { name: "Delete my account", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  return {
    asked,
    dialog,
    confirm: () => dialog.getByRole("button", { name: "Yes, delete my account" }).click(),
  };
}

const COULDNT_CANCEL =
  "We couldn't cancel your membership, so your account wasn't deleted. Try again in a moment.";
const CANCELLED_NOT_DELETED =
  "Your membership was cancelled, but your account wasn't deleted. Try again in a moment.";

// Not a supporter (no badge), but with a billing account: a card that stopped working, say. They
// may still be charged, so there is always a way to their membership, even while sales are off.
test("someone_with_a_billing_account_can_always_manage_it", async ({ browser }) => {
  const { context, page } = await seedWindow(browser, SEED_LAPSED);
  try {
    await page.goto("/settings/account");
    await waitForApp(page);
    await expect(page.getByRole("switch", { name: "Try new features early" })).toHaveCount(0);
    await page.getByRole("link", { name: "Manage membership" }).click();
    await expect(page).toHaveURL(/\/supporter$/);
    const manage = page.getByRole("button", { name: "Manage membership" });
    await page.route("**/functions/v1/billing", (route) =>
      route.fulfill({ status: 404, json: { error: "no_customer" } }),
    );
    await manage.click();
    await expect(page.getByText("You don't have a membership to manage.")).toBeVisible();
    await page.unrouteAll();

    const failed = await confirmDeletion(page, {
      status: 502,
      json: { error: "stripe_unavailable" },
    });
    await expect(failed.dialog.getByText(/Your membership is cancelled/)).toBeVisible();
    await failed.confirm();
    await expect(failed.dialog.getByRole("alert")).toHaveText(COULDNT_CANCEL);
    expect(failed.asked).toEqual(["cancel_all"]);
  } finally {
    await context.close();
  }
});

test("deleting_an_account_cancels_the_membership_first", async ({ browser }) => {
  const { context, page } = await seedWindow(browser, SEED_SUPPORTER.email);
  try {
    // Cancelling fails: the account is not deleted.
    const failed = await confirmDeletion(page, {
      status: 502,
      json: { error: "stripe_unavailable" },
    });
    await expect(failed.dialog.getByText(/Your membership is cancelled/)).toBeVisible();
    await failed.confirm();
    await expect(failed.dialog.getByRole("alert")).toHaveText(COULDNT_CANCEL);
    expect(failed.asked).toEqual(["cancel_all"]);
    await page.unrouteAll();

    // Cancelling works: only then is the account deleted.
    const worked = await confirmDeletion(page, { status: 200, json: { ok: true } });
    await worked.confirm();
    await expect(worked.dialog.getByRole("alert")).toHaveText(CANCELLED_NOT_DELETED);
    expect(worked.asked).toEqual(["cancel_all", "delete"]);
  } finally {
    await context.close();
  }
});

// The real thing, with no Stripe settings at all (as in production until sales open).
test("someone_without_a_membership_can_delete_their_account", async ({ browser }) => {
  const { page } = await otherUser(browser);
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("button", { name: "Delete my account", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(/membership/i)).toHaveCount(0);
  const cancel = page.waitForResponse(
    (r) => r.url().endsWith("/functions/v1/billing") && r.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "Yes, delete my account" }).click();
  expect(await (await cancel).json()).toEqual({ ok: true });
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);
});
