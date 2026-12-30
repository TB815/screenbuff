import { expect, test } from "@playwright/test";
import { claim, newEmail, newUserAtHome, requestCode, signInWithCode, waitForApp } from "./helpers";
import {
  CAPTCHA_REFUSED,
  catchCodeRequests,
  checksStarted,
  fakeCloudflare,
  widgetOptions,
  WITH_KEY,
} from "./turnstile";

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

// The bot check (Cloudflare Turnstile, faked in turnstile.ts). More cases: human-check.spec.ts.

test("sends_token_with_code_request", async ({ page }) => {
  await fakeCloudflare(page, "pass");
  const tokens = await catchCodeRequests(page);
  await page.goto(`${WITH_KEY}/sign-in`);
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Email" }).fill("someone@example.test");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByRole("textbox", { name: "6-digit code" })).toBeVisible();
  expect(tokens).toEqual(["fake-token-1"]);
  // Cloudflare's published test key, from the server's settings; hidden unless it needs the person.
  expect(await widgetOptions(page)).toEqual([
    { sitekey: "1x00000000000000000000AA", appearance: "interaction-only" },
  ]);
});

test("failed_check_shows_message", async ({ page }) => {
  await fakeCloudflare(page, "block", "block", "pass");
  // Supabase's setting is on: it refuses a request that has no token.
  const tokens = await catchCodeRequests(page, (token) => (token ? null : CAPTCHA_REFUSED));
  await page.goto(`${WITH_KEY}/sign-in`);
  await waitForApp(page);
  const email = page.getByRole("textbox", { name: "Email" });
  await email.fill("someone@example.test");
  await expect.poll(() => checksStarted(page)).toBe(1);
  await page.waitForTimeout(100);
  const send = page.getByRole("button", { name: "Send me a code" });
  await send.click();
  await expect(page.getByRole("alert").filter({ hasText: "human" })).toHaveText(
    "We couldn't check you're human. Try again.",
  );
  expect(tokens).toEqual([null]);
  await expect(email).toHaveValue("someone@example.test");
  // Pressing the same button is how to try again.
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page.getByRole("textbox", { name: "6-digit code" })).toBeVisible();
  expect(tokens).toEqual([null, "fake-token-3"]);
});

test("resend_gets_new_token", async ({ page }) => {
  await fakeCloudflare(page, "pass");
  const tokens = await catchCodeRequests(page);
  await page.goto(`${WITH_KEY}/sign-in`);
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Email" }).fill("someone@example.test");
  await page.getByRole("button", { name: "Send me a code" }).click();
  const resend = page.getByRole("button", { name: "Send a new code" });
  await resend.click();
  await expect(page.getByText("We sent a new code. It works for 10 minutes.")).toBeVisible();
  await resend.click();
  await expect.poll(() => tokens.length).toBe(3);
  expect(tokens.every((token) => token?.startsWith("fake-token-"))).toBe(true);
  expect(new Set(tokens).size).toBe(3);
});

test("no_key_means_no_widget", async ({ page }) => {
  const cloudflare: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("cloudflare")) cloudflare.push(request.url());
  });
  const tokens = await catchCodeRequests(page);
  await page.goto("/sign-in");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Email" }).fill("someone@example.test");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByRole("textbox", { name: "6-digit code" })).toBeVisible();
  expect(tokens).toEqual([null]);
  expect(cloudflare).toEqual([]);
  await expect(page.locator("[data-human-check]")).toHaveCount(0);
});
