import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  AMELIE,
  cleanUpAccounts,
  openLogDialog,
  openProfile,
  random,
  rate,
  requestCode,
  waitForApp,
} from "./helpers";
import { waitForCode } from "./mailpit";

const { userOn, otherUser } = cleanUpAccounts();

/** Logs Amélie Rêve with a rating and a review. */
async function logWithReview(page: Page, review: string) {
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("textbox", { name: "Review" }).fill(review);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "You rated it 4.0" })).toBeVisible();
}

function reviewBy(page: Page, username: string) {
  return page.getByRole("article").filter({ hasText: `@${username}` });
}

/** The seeded staff account (supabase/seed.sql), signed in with an email code in its own window. */
async function staffWindow(browser: Browser) {
  const email = "e2e_staff@example.test";
  const context = await browser.newContext();
  const page = await context.newPage();
  const seen = await requestCode(page, email);
  await page.getByRole("textbox", { name: "6-digit code" }).fill(await waitForCode(email, seen));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await waitForApp(page);
  return { context, page };
}

test("report-remove-and-undo", async ({ page, browser }) => {
  const a = await userOn(page);
  const text = `You are all idiots and I hate you ${random()}`;
  await logWithReview(page, text);

  const b = await otherUser(browser);
  await b.page.goto(AMELIE);
  await waitForApp(b.page);
  await reviewBy(b.page, a.username).getByRole("button", { name: "Report" }).click();
  const sheet = b.page.getByRole("dialog", { name: "Report this review" });
  await expect(sheet.getByRole("button", { name: "Send report" })).toBeDisabled();
  await sheet.getByRole("radio", { name: "Harassment or hate" }).click();
  await sheet.getByRole("button", { name: "Send report" }).click();
  await expect(sheet.getByText("Thanks. We'll take a look.")).toBeVisible();
  await expect(sheet.getByRole("button", { name: `Mute @${a.username}` })).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  const staff = await staffWindow(browser);
  try {
    // The staff account gets a Moderation link in the header, with the count.
    await expect(staff.page.getByRole("link", { name: /^Moderation/ })).toBeVisible();
    await staff.page.goto("/admin");
    await waitForApp(staff.page);
    const first = staff.page
      .getByRole("region", { name: "Open cases" })
      .getByRole("button")
      .first();
    await expect(first).toContainText(text);
    await expect(first).toContainText("Harassment or hate");
    await first.click();
    await expect(staff.page).toHaveURL(/\/admin\/review/);
    await waitForApp(staff.page);
    await expect(staff.page.getByText(text).first()).toBeVisible();
    await expect(staff.page.getByText(`@${b.username}`).first()).toBeVisible();
    // Remove it, with a warning (the first step on the ladder).
    await staff.page.getByRole("checkbox", { name: /Also remove it/ }).click();
    await staff.page.getByRole("button", { name: "Warn, suggested" }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
    await expect(staff.page.getByText(text)).toHaveCount(0);

    // A sees the notice on Home.
    await page.goto("/home");
    await waitForApp(page);
    const notice = page.getByRole("status").filter({ hasText: "was removed because" });
    await expect(notice).toContainText(
      "Your review of Amélie Rêve was removed because it broke the community guidelines (harassment).",
    );
    await expect(notice).toContainText(
      "Please keep it friendly. Another break may limit your account.",
    );
    await expect(notice).toContainText("support@screenbuff.app");

    // The text is gone for B.
    await b.page.goto(AMELIE);
    await waitForApp(b.page);
    await expect(b.page.getByText(text)).toHaveCount(0);

    // Undo from Recent actions brings it back.
    await staff.page.goto("/admin");
    await waitForApp(staff.page);
    await staff.page.getByRole("tab", { name: "Recent actions" }).click();
    const row = staff.page
      .getByRole("listitem")
      .filter({ hasText: `@${a.username}` })
      .filter({ hasText: "Removed" });
    await row.getByRole("button", { name: /^Undo/ }).click();
    await expect(row.getByText("Undone")).toBeVisible();
    await b.page.reload();
    await waitForApp(b.page);
    await expect(b.page.getByText(text)).toBeVisible();
  } finally {
    // Closes the staff window. A failed run leaves nothing open: deleting the accounts (the
    // clean-up after each test) cascades to their reports and actions.
    await staff.context.close();
  }
});

test("block-and-unblock", async ({ page, browser }) => {
  const a = await userOn(page);
  const text = `Honest thoughts from the blocker ${random()}`;
  await logWithReview(page, text);
  const b = await otherUser(browser);
  await b.page.goto(AMELIE);
  await expect(b.page.getByText(text)).toBeVisible();

  await openProfile(page, b.username);
  await page.getByRole("button", { name: /^More actions for/ }).click();
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByText(`You blocked @${b.username}`)).toBeVisible();

  // B can't tell why: the same words as for a suspended account.
  await openProfile(b.page, a.username);
  await expect(b.page.getByText("This account isn't available.")).toBeVisible();
  await b.page.goto(AMELIE);
  await waitForApp(b.page);
  await expect(b.page.getByRole("tab", { name: "Reviews" }).first()).toBeVisible();
  await expect(b.page.getByText(text)).toHaveCount(0);

  await page.getByRole("button", { name: "Unblock" }).click();
  await expect(page.getByText(`You blocked @${b.username}`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
});

test("muted-word", async ({ page, browser }) => {
  await userOn(page);
  await page.goto("/settings/safety");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Word or phrase" }).fill("twist");
  await page.getByRole("button", { name: "Mute word" }).click();
  await expect(page.getByText("twist", { exact: true })).toBeVisible();

  const b = await otherUser(browser);
  const text = `What a Twist at the very end ${random()}`;
  await logWithReview(b.page, text);

  await page.goto(AMELIE);
  await waitForApp(page);
  const review = reviewBy(page, b.username);
  await expect(review.getByText("Hidden: mentions a muted word")).toBeVisible();
  await expect(review.getByText(text)).toHaveCount(0);
  await review.getByRole("button", { name: "Show" }).click();
  await expect(review.getByText(text)).toBeVisible();
});

test("who-can-comment", async ({ page, browser }) => {
  const a = await userOn(page);
  await logWithReview(page, `Please talk about this one ${random()}`);
  await page.goto("/settings/safety");
  await waitForApp(page);
  const following = page.getByRole("radio", { name: "People I follow" });
  const saved = page.waitForResponse(
    (r) => r.url().includes("/rest/v1/profiles") && r.request().method() === "PATCH",
  );
  await following.click();
  expect((await saved).ok()).toBe(true);
  await expect(following).toHaveAttribute("aria-checked", "true");
  // It sticks.
  await page.reload();
  await waitForApp(page);
  await expect(page.getByRole("radio", { name: "People I follow" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  const b = await otherUser(browser);
  await b.page.goto(AMELIE);
  await waitForApp(b.page);
  await reviewBy(b.page, a.username)
    .getByRole("link", { name: /^Comments on/ })
    .click();
  await expect(b.page).toHaveURL(/\/review\/\d+/);
  await waitForApp(b.page);
  await b.page.getByRole("textbox", { name: "Write a comment" }).fill("Nice one!");
  await b.page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(b.page.getByText(`Only people @${a.username} follows can comment.`)).toBeVisible();
});

test("not-staff", async ({ page }) => {
  await userOn(page);
  await page.goto("/admin");
  await waitForApp(page);
  await expect(page.getByText("We couldn't find that one.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Moderation/ })).toHaveCount(0);
  await page.goto("/admin/review:1");
  await expect(page.getByText("We couldn't find that one.")).toBeVisible();
});

test("guidelines-are-public", async ({ page }) => {
  await page.goto("/guidelines");
  await expect(page.getByRole("heading", { name: "Community guidelines" })).toBeVisible();
  await expect(page.getByText("support@screenbuff.app").first()).toBeVisible();
  await expect(page.getByText(/may be checked automatically.*by outside services/)).toBeVisible();
});
