// The join step and the legal pages. The step is one switch for the whole local database, so these run in
// the "checks" project, after every other spec (see playwright.config.ts).
import { expect, test, type Page } from "@playwright/test";
import { accountExists, setJoin } from "./checks-db";
import {
  claim,
  deleteAccount,
  newEmail,
  newUserAtHome,
  random,
  requestCode,
  skipSetup,
  waitForApp,
} from "./helpers";
import { waitForCode } from "./mailpit";

test.beforeEach(() => setJoin(false));
test.afterAll(() => setJoin(false));

async function signIn(page: Page, email: string) {
  const seen = await requestCode(page, email);
  await page.getByRole("textbox", { name: "6-digit code" }).fill(await waitForCode(email, seen));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function answer(page: Page, month: number, year: number) {
  await expect(page).toHaveURL(/\/welcome\/start$/);
  await expect(page.getByRole("heading", { name: "Before you start" })).toBeVisible();
  await page.getByRole("textbox", { name: "Month (1 to 12)" }).fill(String(month));
  await page.getByRole("textbox", { name: "Year" }).fill(String(year));
  for (const box of await page.getByRole("checkbox").all()) await box.click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Yes, that's right" }).click();
}

test("legal pages exist once they are published", async ({ page }) => {
  await page.goto("/legal/terms");
  await expect(page.getByRole("heading", { name: "Terms of Service" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Terms of Service" })).toHaveCount(0);

  setJoin(true);
  await page.goto("/");
  await waitForApp(page);
  await page.getByRole("link", { name: "Terms of Service" }).click();
  await expect(page).toHaveURL(/\/legal\/terms$/);
  await expect(page.getByRole("heading", { name: "Terms of Service", level: 1 })).toBeVisible();
  // Not published, so it is only words.
  await expect(page.getByText("Supporter Terms")).toBeVisible();
  await expect(page.getByRole("link", { name: "Supporter Terms" })).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Privacy Policy" }).click();
  await expect(page).toHaveURL(/\/legal\/privacy$/);
  await expect(page.getByText("A year")).toBeVisible();
});

test("a new person agrees, then picks a username", async ({ page, context }) => {
  setJoin(true);
  await signIn(page, newEmail());
  await expect(page).toHaveURL(/\/welcome\/start$/);
  await waitForApp(page);
  // Nowhere else to go, except to read what they are asked to agree to, in a new tab.
  await page.goto("/welcome/username");
  await expect(page).toHaveURL(/\/welcome\/start$/);
  await waitForApp(page);
  const opened = context.waitForEvent("page");
  await page.getByRole("link", { name: "Terms", exact: true }).click();
  const terms = await opened;
  await expect(terms.getByRole("heading", { name: "1. Rules" })).toBeVisible();
  await terms.close();

  await answer(page, 3, 1990);
  await expect(page).toHaveURL(/\/welcome\/username$/);
  await claim(page, `e2e_${random()}`);
  await skipSetup(page);
  await page.goto("/welcome/start");
  await expect(page).toHaveURL(/\/home$/);
  await deleteAccount(page);
});

test("someone too young is deleted, and can't simply answer again", async ({ page }) => {
  setJoin(true);
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL(/\/welcome\/start$/);
  await waitForApp(page);
  expect(accountExists(email)).toBe(true);
  await answer(page, 1, new Date().getFullYear() - 5);
  await expect(page).toHaveURL(/\/join-closed$/);
  await expect(page.getByRole("heading", { name: /Sorry, you can't use/ })).toBeVisible();
  expect(accountExists(email)).toBe(false);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);

  await signIn(page, email);
  await expect(page).toHaveURL(/\/join-closed$/);
  await expect.poll(() => accountExists(email)).toBe(false);
});

test("a new person can say no, and their account goes", async ({ page }) => {
  setJoin(true);
  const email = newEmail();
  await signIn(page, email);
  await expect(page).toHaveURL(/\/welcome\/start$/);
  await waitForApp(page);
  await page.getByRole("button", { name: "No thanks, delete my account" }).click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
  expect(accountExists(email)).toBe(false);
});

test("someone who was here already is asked once, and can take their data instead", async ({
  page,
}) => {
  await newUserAtHome(page);
  setJoin(true);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/welcome\/start$/);
  await waitForApp(page);
  await expect(page.getByRole("button", { name: /No thanks/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Download your data" }).click();
  await expect(page).toHaveURL(/\/settings\/export$/);
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/settings\/account$/);
  await page.goto("/home");
  await waitForApp(page);
  await answer(page, 3, 1990);
  await expect(page).toHaveURL(/\/home$/);
  await deleteAccount(page);
});
