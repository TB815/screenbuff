import { expect, test } from "@playwright/test";
import { claim, newEmail, newUserAtHome, requestCode, signInWithCode } from "./helpers";

// The signed-out landing page, exactly (not just any URL ending in a slash).
const LANDING = /^https?:\/\/[^/]+\/$/;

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
