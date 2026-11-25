import { expect, test, type Page } from "@playwright/test";
import { seenMessages, waitForCode } from "./mailpit";

const random = () => Math.random().toString(36).slice(2, 10);
// The signed-out landing page, exactly (not just any URL ending in a slash).
const LANDING = /^https?:\/\/[^/]+\/$/;
const newEmail = () => `e2e_${random()}@example.test`;

async function requestCode(page: Page, email: string): Promise<Set<string>> {
  const seen = await seenMessages(email);
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByRole("textbox", { name: "6-digit code" })).toBeVisible();
  return seen;
}

/** Signs in with an email code and waits for the username screen. */
async function signInWithCode(page: Page, email: string) {
  const seen = await requestCode(page, email);
  const code = await waitForCode(email, seen);
  await page.getByRole("textbox", { name: "6-digit code" }).fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\/username$/);
  await expect(page.getByRole("heading", { name: "Pick your username" })).toBeVisible();
}

async function claim(page: Page, username: string) {
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByRole("button", { name: "Save username" }).click();
}

/** A brand-new user with a username, sitting on Home. */
async function newUserAtHome(page: Page): Promise<{ email: string; username: string }> {
  const email = newEmail();
  const username = `e2e_${random()}`;
  await signInWithCode(page, email);
  await claim(page, username);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText(`Welcome, @${username}`)).toBeVisible();
  return { email, username };
}

test("email-code-signup", async ({ page }) => {
  await newUserAtHome(page);
});

test("wrong-code", async ({ page }) => {
  await requestCode(page, newEmail());
  const codeField = page.getByRole("textbox", { name: "6-digit code" });
  await codeField.fill("000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByText("That code didn't work. Check your email or send a new one."),
  ).toBeVisible();
  await expect(codeField).toBeEditable();
  await codeField.fill("123456");
  await expect(codeField).toHaveValue("123456");
});

test("code-step-buttons-wait-for-sign-in", async ({ page }) => {
  await requestCode(page, newEmail());
  // Hold the code check until we've looked at the buttons.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/auth/v1/verify*", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("textbox", { name: "6-digit code" }).fill("000000");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Send a new code" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Use a different email" })).toBeDisabled();
  release();
  await expect(
    page.getByText("That code didn't work. Check your email or send a new one."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Send a new code" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Use a different email" })).toBeEnabled();
});

test("username-taken", async ({ page }) => {
  await signInWithCode(page, newEmail());
  await claim(page, "alice");
  await expect(page.getByText("Someone already has that one. Try another?")).toBeVisible();
  await expect(page).toHaveURL(/\/welcome\/username$/);
});

test("sign-out", async ({ page }) => {
  await newUserAtHome(page);
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(LANDING);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("delete-account", async ({ page }) => {
  const { email } = await newUserAtHome(page);
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("button", { name: "Account settings" }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await page.getByRole("button", { name: "Delete my account", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("You can't undo this.");
  await dialog.getByRole("button", { name: "Yes, delete my account" }).click();
  await expect(page).toHaveURL(LANDING);
  // Same email again: a fresh account, so it starts at the username screen.
  await signInWithCode(page, email);
});
