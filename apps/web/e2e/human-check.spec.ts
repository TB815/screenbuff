// The bot check at sign-in (Cloudflare Turnstile) in the less usual cases, and the bare page the
// phone app shows. The four main cases are in auth.spec.ts. Cloudflare is faked: see turnstile.ts.
import { expect, test, type Page } from "@playwright/test";
import { waitForApp } from "./helpers";
import {
  CAPTCHA_REFUSED,
  catchCodeRequests,
  checksStarted,
  CLOUDFLARE,
  expireToken,
  fakeCloudflare,
  WITH_KEY,
} from "./turnstile";

const FAILED = "We couldn't check you're human. Try again.";
const emailField = (page: Page) => page.getByRole("textbox", { name: "Email" });
const sendButton = (page: Page) => page.getByRole("button", { name: "Send me a code" });
const codeField = (page: Page) => page.getByRole("textbox", { name: "6-digit code" });

async function openSignIn(page: Page, email = "someone@example.test") {
  await page.goto(`${WITH_KEY}/sign-in`);
  await waitForApp(page);
  await emailField(page).fill(email);
}

test("an expired check is done again, without an error", async ({ page }) => {
  await fakeCloudflare(page, "pass");
  const tokens = await catchCodeRequests(page);
  await openSignIn(page);
  await expect.poll(() => checksStarted(page)).toBe(1);
  await page.waitForTimeout(100);
  await expireToken(page);
  await sendButton(page).click();
  await expect(codeField(page)).toBeVisible();
  expect(tokens).toEqual(["fake-token-2"]);
});

test("a check left for longer than its five minutes is done again", async ({ page }) => {
  await page.clock.install();
  await fakeCloudflare(page, "pass");
  const tokens = await catchCodeRequests(page);
  await openSignIn(page);
  await page.clock.runFor(1000);
  await expect.poll(() => checksStarted(page)).toBe(1);
  // The page slept (a closed laptop): Cloudflare's own expiry never got to run.
  await page.clock.setSystemTime(Date.now() + 10 * 60_000);
  await sendButton(page).click();
  await page.clock.runFor(1000);
  await expect(codeField(page)).toBeVisible();
  expect(tokens).toEqual(["fake-token-2"]);
});

test("the button waits for a check that is still running, then sends", async ({ page }) => {
  await fakeCloudflare(page, "interactive");
  const tokens = await catchCodeRequests(page);
  await openSignIn(page);
  const before = await sendButton(page).boundingBox();
  await sendButton(page).click();
  await expect(sendButton(page)).toHaveAttribute("aria-busy", "true");
  await expect(page.getByRole("status")).toContainText("Finish the check below");
  // Nothing above it moved to make room.
  expect(await sendButton(page).boundingBox()).toEqual(before);
  expect(tokens).toEqual([]);
  await page.getByRole("button", { name: "Verify you are human" }).click();
  await expect(codeField(page)).toBeVisible();
  expect(tokens).toEqual(["fake-token-1"]);
});

test("editing the email or pressing Enter again while it waits changes nothing", async ({
  page,
}) => {
  await fakeCloudflare(page, "interactive");
  const tokens = await catchCodeRequests(page);
  await openSignIn(page, "first@example.test");
  await sendButton(page).click();
  await expect(page.getByRole("status")).toContainText("Finish the check below");
  await emailField(page).fill("second@example.test");
  await emailField(page).press("Enter");
  await page.getByRole("button", { name: "Verify you are human" }).click();
  // The code went to the first address, so that is the one it names and signs in.
  await expect(page.getByText("We sent a 6-digit code to first@example.test.")).toBeVisible();
  expect(tokens).toEqual(["fake-token-1"]);
});

test("a check that never answers does not hold the button for ever", async ({ page }) => {
  await page.clock.install();
  await fakeCloudflare(page, "hang");
  const tokens = await catchCodeRequests(page, () => CAPTCHA_REFUSED);
  await openSignIn(page);
  await page.clock.runFor(1000);
  await sendButton(page).click();
  await expect(page.getByRole("status")).toContainText("Checking you're human…");
  await page.clock.runFor(16_000);
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(sendButton(page)).toBeEnabled();
  expect(tokens).toEqual([null]);
});

test("script blocked, setting off: the code is still sent", async ({ page }) => {
  await page.route(CLOUDFLARE, (route) => route.abort());
  const tokens = await catchCodeRequests(page);
  await openSignIn(page);
  await sendButton(page).click();
  await expect(codeField(page)).toBeVisible();
  expect(tokens).toEqual([null]);
});

test("script blocked, setting on: plain words, the email stays, and trying again works", async ({
  page,
}) => {
  let blocked = true;
  await fakeCloudflare(page, "pass");
  await page.route(CLOUDFLARE, (route) => (blocked ? route.abort() : route.fallback()));
  const tokens = await catchCodeRequests(page, (token) => (token ? null : CAPTCHA_REFUSED));
  await openSignIn(page, "keep@example.test");
  await sendButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: FAILED })).toBeVisible();
  await expect(emailField(page)).toHaveValue("keep@example.test");
  blocked = false;
  await sendButton(page).click();
  await expect(codeField(page)).toBeVisible();
  expect(tokens).toEqual([null, "fake-token-1"]);
});

test("a refused token gets a fresh check, and other errors read as before", async ({ page }) => {
  await fakeCloudflare(page, "pass");
  const limited = {
    status: 429,
    body: { code: 429, error_code: "over_email_send_rate_limit", msg: "slow down" },
  };
  const tokens = await catchCodeRequests(page, (_token, count) =>
    count === 1 ? CAPTCHA_REFUSED : count === 2 ? limited : null,
  );
  await openSignIn(page);
  await sendButton(page).click();
  await expect(page.getByText(FAILED)).toBeVisible();
  await sendButton(page).click();
  await expect(page.getByText("We couldn't send a code just now.", { exact: false })).toBeVisible();
  await expect(page.getByText(FAILED)).toHaveCount(0);
  await sendButton(page).click();
  await expect(codeField(page)).toBeVisible();
  expect(tokens).toEqual(["fake-token-1", "fake-token-2", "fake-token-3"]);
});

// ---------------------------------------------------------------- /app-check

/** Opens /app-check as the app's WebView would, recording everything posted to anyone. */
async function openAppCheck(page: Page, { inApp = true } = {}) {
  await page.addInitScript((app) => {
    const win = window as unknown as Record<string, unknown>;
    win.__posted = [];
    win.__leaked = [];
    if (app) {
      win.ReactNativeWebView = {
        postMessage: (message: unknown) => (win.__posted as unknown[]).push(message),
      };
    }
    window.postMessage = ((message: unknown) =>
      (win.__leaked as unknown[]).push(message)) as typeof window.postMessage;
  }, inApp);
  return page.goto(`${WITH_KEY}/app-check`);
}
const read = (page: Page, name: "__posted" | "__leaked") =>
  page.evaluate((key) => (window as unknown as Record<string, unknown[]>)[key], name);
const posted = async (page: Page) =>
  ((await read(page, "__posted")) as string[]).map((message) => JSON.parse(message) as object);

test("app-check: the token goes to the app and nowhere else", async ({ page, context }) => {
  const logs: string[] = [];
  const requests: string[] = [];
  page.on("console", (message) => logs.push(message.text()));
  page.on("request", (request) => requests.push(request.url()));
  await fakeCloudflare(page, "pass");
  const response = await openAppCheck(page);
  await expect.poll(() => posted(page)).toEqual([{ type: "token", token: "fake-token-1" }]);

  expect(await read(page, "__leaked")).toEqual([]);
  expect(page.url()).toBe(`${WITH_KEY}/app-check`);
  expect(logs.join("\n")).not.toContain("fake-token");
  // Only the page itself and Cloudflare: no analytics, error reports or Supabase.
  for (const url of requests) {
    expect(url).toMatch(/^(http:\/\/127\.0\.0\.1:3101\/|https:\/\/challenges\.cloudflare\.com\/)/);
  }
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

  const headers = response?.headers() ?? {};
  expect(headers["x-robots-tag"]).toContain("noindex");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["set-cookie"]).toBeUndefined();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
});

test("app-check: says when the check fails, expires or needs the person", async ({ page }) => {
  await fakeCloudflare(page, "block", "interactive");
  await openAppCheck(page);
  await expect(page.getByText(FAILED)).toBeVisible();
  expect(await posted(page)).toEqual([{ type: "failed", reason: "blocked" }]);
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByRole("button", { name: "Verify you are human" }).click();
  await expect
    .poll(() => posted(page))
    .toEqual([
      { type: "failed", reason: "blocked" },
      { type: "interactive" },
      { type: "token", token: "fake-token-2" },
    ]);
  await expireToken(page);
  await expect.poll(async () => (await posted(page)).at(-1)).toEqual({ type: "expired" });
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("app-check: script blocked", async ({ page }) => {
  await page.route(CLOUDFLARE, (route) => route.abort());
  await openAppCheck(page);
  await expect(page.getByText(FAILED)).toBeVisible();
  expect(await posted(page)).toEqual([{ type: "failed", reason: "unavailable" }]);
});

test("app-check: outside the app the token goes nowhere", async ({ page }) => {
  await fakeCloudflare(page, "pass");
  await openAppCheck(page, { inApp: false });
  await expect.poll(() => checksStarted(page)).toBe(1);
  await page.waitForTimeout(200);
  expect(await read(page, "__leaked")).toEqual([]);
});

test("app-check: without a key it says it isn't in use, and is in no sitemap", async ({
  page,
  request,
}) => {
  const cloudflare: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("cloudflare")) cloudflare.push(r.url());
  });
  await page.addInitScript(() => {
    const posts: unknown[] = [];
    Object.assign(window, {
      __posted: posts,
      ReactNativeWebView: { postMessage: (m: unknown) => posts.push(m) },
    });
  });
  await page.goto("/app-check");
  await expect(page.getByText("This check isn't in use right now.")).toBeVisible();
  expect(await posted(page)).toEqual([{ type: "failed", reason: "off" }]);
  expect(cloudflare).toEqual([]);
  expect(await (await request.get("/sitemap/0.xml")).text()).not.toContain("app-check");
});
