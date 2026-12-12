// Shared steps for the e2e specs: sign up with an email code, get through setup, clean up.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { seenMessages, waitForCode } from "./mailpit";

export const random = () => Math.random().toString(36).slice(2, 10);
export const newEmail = () => `e2e_${random()}@example.test`;

// Seed fixtures (supabase/seed.sql). The Long Intermission is left unrated for catalog.spec.ts,
// so logging tests use Amélie Rêve.
export const AMELIE = "/movie/900000003-amelie-reve";
export const HARBOR = "/tv/900000002-harbor-lights";

/**
 * Waits until React has taken over the page (Providers sets data-hydrated). Typing or clicking
 * before that gets lost, which made the sign-up steps flaky.
 */
export async function waitForApp(page: Page): Promise<void> {
  await page.locator('html[data-hydrated="true"]').waitFor({ state: "attached" });
}

export async function requestCode(page: Page, email: string): Promise<Set<string>> {
  const seen = await seenMessages(email);
  await page.goto("/sign-in");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByRole("textbox", { name: "6-digit code" })).toBeVisible();
  return seen;
}

/** Signs in with an email code and waits for the username screen. */
export async function signInWithCode(page: Page, email: string) {
  const seen = await requestCode(page, email);
  const code = await waitForCode(email, seen);
  await page.getByRole("textbox", { name: "6-digit code" }).fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\/username$/);
  await expect(page.getByRole("heading", { name: "Pick your username" })).toBeVisible();
}

export async function claim(page: Page, username: string) {
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByRole("button", { name: "Save username" }).click();
}

/** From the first setup step, "Skip for now" three times (favorites, services, import) lands on Home. */
export async function skipSetup(page: Page) {
  // Every step is a full page load, so wait for React before each click.
  await expect(page).toHaveURL(/\/welcome\/favorites$/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/welcome\/services$/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/welcome\/import/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/home$/);
}

/** A brand-new user with a username who skipped setup, sitting on Home. */
export async function newUserAtHome(
  page: Page,
  username = `e2e_${random()}`,
): Promise<{ email: string; username: string }> {
  const email = newEmail();
  await signInWithCode(page, email);
  await claim(page, username);
  await skipSetup(page);
  await expect(page.getByText(`Welcome, @${username}`)).toBeVisible();
  return { email, username };
}

/** A second person in their own browser window. */
export async function secondUser(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const user = await newUserAtHome(page);
  return { context, page, ...user };
}

/** Deletes the signed-in account, so test logs don't pile up on the seed titles. */
export async function deleteAccount(page: Page) {
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("button", { name: "Delete my account", exact: true }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Yes, delete my account" })
    .click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
}

/** Opens the log dialog from a title page. */
export async function openLogDialog(page: Page, buttonName: string | RegExp = "Log it") {
  await waitForApp(page);
  await page.getByRole("button", { name: buttonName }).click();
  const dialog = page.getByRole("dialog", { name: "What did you think?" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Sets the half-star rating with the arrow keys (each press is half a star). */
export async function rate(page: Page, stars: number) {
  const slider = page.getByRole("slider", { name: "Your rating" });
  await slider.focus();
  // Down to the minimum first, so this works on a prefilled rating too.
  for (let i = 0; i < 10; i++) await slider.press("ArrowLeft");
  for (let i = 1; i < stars * 2; i++) await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", String(stars));
}

/** Deletes the page's account, finishing setup first if sign-up stopped partway through it. */
async function cleanUp(page: Page) {
  await page.goto("/settings/account");
  await waitForApp(page);
  // Signed out (the account never got made): nothing to delete.
  if (/\/sign-in$/.test(page.url())) return;
  if (/\/welcome\/favorites$/.test(page.url())) await skipSetup(page);
  if (/\/welcome\/services$/.test(page.url())) {
    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/\/welcome\/import/);
  }
  if (/\/welcome\/import/.test(page.url())) {
    await waitForApp(page);
    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page).toHaveURL(/\/home$/);
  }
  await deleteAccount(page);
}

/**
 * Call once at the top of a spec. Every account a test makes through `userOn` or `otherUser` is
 * deleted after the test (newest first), even when it failed. A page is registered before
 * signing up, so a failure partway through sign-up still cleans up.
 */
export function cleanUpAccounts() {
  const made: { page: Page; context?: BrowserContext }[] = [];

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

  return {
    /** A new user on this page (with a random username unless one is given). */
    userOn(page: Page, username?: string) {
      made.push({ page });
      return newUserAtHome(page, username);
    },
    /** A second person in their own browser window. */
    async otherUser(browser: Browser) {
      const context = await browser.newContext();
      const page = await context.newPage();
      made.push({ page, context });
      return { context, page, ...(await newUserAtHome(page)) };
    },
  };
}

export async function openProfile(page: Page, username: string, tab?: string) {
  await page.goto(`/u/${username}${tab ? `?tab=${tab}` : ""}`);
  await waitForApp(page);
}
