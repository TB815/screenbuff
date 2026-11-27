import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  AMELIE,
  deleteAccount,
  newUserAtHome,
  openLogDialog,
  rate,
  skipSetup,
  waitForApp,
} from "./helpers";

// Pages whose accounts each test made, deleted after it even when it failed (newest first).
// A page is registered before signing up, so a failure partway through sign-up still cleans up.
const made: { page: Page; context?: BrowserContext }[] = [];

/** Deletes the page's account, finishing setup first if sign-up stopped partway through it. */
async function cleanUp(page: Page) {
  await page.goto("/settings/account");
  await waitForApp(page);
  // Signed out (the account never got made): nothing to delete.
  if (/\/sign-in$/.test(page.url())) return;
  if (/\/welcome\/favorites$/.test(page.url())) await skipSetup(page);
  if (/\/welcome\/services$/.test(page.url())) {
    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/\/home$/);
  }
  await deleteAccount(page);
}

test.afterEach(async () => {
  const testInfo = test.info();
  const errors: unknown[] = [];
  for (const { page, context } of made.splice(0).reverse()) {
    try {
      await cleanUp(page);
    } catch (error) {
      errors.push(error);
    }
    await context?.close();
  }
  // A failed test already reports its own error; only a clean-up failure after a pass is news.
  if (errors.length && testInfo.status === testInfo.expectedStatus) throw errors[0];
});

/** A new user on this page, registered for clean-up before sign-up starts. */
async function userOn(page: Page) {
  made.push({ page });
  return newUserAtHome(page);
}

/** A second person in their own browser window, registered for clean-up the same way. */
async function otherUser(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  made.push({ page, context });
  return { context, page, ...(await newUserAtHome(page)) };
}

async function openProfile(page: Page, username: string, tab?: string) {
  await page.goto(`/u/${username}${tab ? `?tab=${tab}` : ""}`);
  await waitForApp(page);
}

test("follow-public", async ({ page, browser }) => {
  const a = await userOn(page);

  // A signed-out visitor sees a public profile's counts too.
  const visitor = await browser.newContext();
  try {
    const anon = await visitor.newPage();
    await openProfile(anon, a.username);
    await expect(anon.getByRole("button", { name: "0 followers" })).toBeVisible();
    await expect(anon.getByRole("button", { name: "0 following" })).toBeVisible();
  } finally {
    await visitor.close();
  }

  const b = await otherUser(browser);
  await openProfile(b.page, a.username);
  await expect(b.page.getByRole("button", { name: "0 followers" })).toBeVisible();
  await b.page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.page.getByRole("button", { name: "Following", exact: true })).toBeVisible();
  await expect(b.page.getByRole("button", { name: "1 followers" })).toBeVisible();

  // A sees the new follower on their own profile, and on their Followers page.
  await openProfile(page, a.username);
  await expect(page.getByRole("button", { name: "1 followers" })).toBeVisible();
  await page.getByRole("button", { name: "1 followers" }).click();
  await expect(page).toHaveURL(new RegExp(`/u/${a.username}/followers$`));
  await expect(page.getByRole("link", { name: new RegExp(`@${b.username}`) })).toBeVisible();
  await expect(page.getByRole("button", { name: `Remove @${b.username}` })).toBeVisible();

  // Following asks first, then goes back to Follow.
  await b.page.getByRole("button", { name: "Following", exact: true }).click();
  const confirm = b.page.getByRole("dialog", { name: `Unfollow @${a.username}?` });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Unfollow", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(b.page.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
  await expect(b.page.getByRole("button", { name: "0 followers" })).toBeVisible();
});

test("private-account-flow", async ({ page, browser }) => {
  const a = await userOn(page);
  // Something in A's diary for B to see once approved.
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/settings/account");
  await waitForApp(page);
  await expect(page.getByText("Only people you approve can see your activity.")).toBeVisible();
  const privateSwitch = page.getByRole("switch", { name: "Private account" });
  await expect(privateSwitch).toHaveAttribute("aria-checked", "false");
  const saved = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/profiles") && r.request().method() === "PATCH",
  );
  await privateSwitch.click();
  await expect(privateSwitch).toHaveAttribute("aria-checked", "true");
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await waitForApp(page);
  await expect(page.getByRole("switch", { name: "Private account" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  const b = await otherUser(browser);
  await openProfile(b.page, a.username, "diary");
  await expect(b.page.getByText("This account is private.")).toBeVisible();
  await expect(b.page.getByText("Amélie Rêve")).toHaveCount(0);
  await b.page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.page.getByRole("button", { name: "Requested", exact: true })).toBeVisible();

  // A approves from Settings → Follow requests.
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("link", { name: "Follow requests" }).click();
  await expect(page).toHaveURL(/\/settings\/requests$/);
  await waitForApp(page);
  await expect(page.getByRole("link", { name: new RegExp(`@${b.username}`) })).toBeVisible();
  await page.getByRole("button", { name: `Approve @${b.username}` }).click();
  await expect(page.getByText("No requests right now.")).toBeVisible();

  await openProfile(b.page, a.username, "diary");
  await expect(b.page.getByText("This account is private.")).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: "Following", exact: true })).toBeVisible();
  await expect(b.page.getByText("Amélie Rêve")).toBeVisible();
});

test("notification-settings-toggle", async ({ page }) => {
  await userOn(page);
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("link", { name: "Notifications" }).click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await waitForApp(page);

  for (const label of [
    "New followers",
    "Follow requests",
    "Accepted requests",
    "Likes on your reviews",
    "Likes on your lists",
    "Comments",
    "Mentions",
    "List invitations",
  ]) {
    await expect(page.getByRole("switch", { name: label })).toHaveAttribute("aria-checked", "true");
  }

  const saved = page.waitForResponse((r) => r.url().includes("/rpc/set_notification_setting"));
  await page.getByRole("switch", { name: "Comments" }).click();
  await expect(page.getByRole("switch", { name: "Comments" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await waitForApp(page);
  await expect(page.getByRole("switch", { name: "Comments" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(page.getByRole("switch", { name: "Mentions" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
