import { expect, test, type Request } from "@playwright/test";
import { AMELIE, cleanUpAccounts, openLogDialog, openProfile, rate, waitForApp } from "./helpers";

const { userOn, otherUser } = cleanUpAccounts();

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
  await expect(
    page.getByText(
      "Only people you approve can see your activity. People who already follow you still can.",
    ),
  ).toBeVisible();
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

test("going-public-asks-first", async ({ page, browser }) => {
  const a = await userOn(page);
  await page.goto("/settings/account");
  await waitForApp(page);
  const privateSwitch = page.getByRole("switch", { name: "Private account" });
  const isSave = (r: Request) => r.url().includes("/rest/v1/profiles") && r.method() === "PATCH";

  // Going private doesn't ask. The switch waits for the save.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rest/v1/profiles*", async (route) => {
    if (isSave(route.request())) await held;
    await route.continue();
  });
  await privateSwitch.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(privateSwitch).toHaveAttribute("aria-checked", "true");
  await expect(privateSwitch).toHaveAttribute("aria-disabled", "true");
  release();
  await expect(privateSwitch).not.toHaveAttribute("aria-disabled", "true");

  const b = await otherUser(browser);
  await openProfile(b.page, a.username);
  await b.page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.page.getByRole("button", { name: "Requested", exact: true })).toBeVisible();

  // Going public asks, and Cancel leaves everything as it was.
  let saves = 0;
  page.on("request", (r) => {
    if (isSave(r)) saves++;
  });
  await privateSwitch.click();
  const dialog = page.getByRole("dialog", { name: "Make your account public?" });
  await expect(
    dialog.getByText(
      "Anyone will be able to see your activity, and people waiting to follow you will be approved.",
    ),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(privateSwitch).toHaveAttribute("aria-checked", "true");
  expect(saves).toBe(0);

  await privateSwitch.click();
  const saved = page.waitForResponse((r) => isSave(r.request()));
  await dialog.getByRole("button", { name: "Make public" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(dialog).toBeHidden();
  await expect(privateSwitch).toHaveAttribute("aria-checked", "false");
  await openProfile(b.page, a.username);
  await expect(b.page.getByRole("button", { name: "Following", exact: true })).toBeVisible();
});

test("notification-settings-toggle", async ({ page }) => {
  await userOn(page);
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("link", { name: "Notifications", exact: true }).click();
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
