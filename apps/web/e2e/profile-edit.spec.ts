import { expect, test, type Page } from "@playwright/test";
import { cleanUpAccounts, openProfile, waitForApp } from "./helpers";

const { userOn } = cleanUpAccounts();

async function openEditProfile(page: Page) {
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("link", { name: "Edit profile" }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await waitForApp(page);
}

test("edit name and bio, change username, old link forwards, second change waits", async ({
  page,
}) => {
  const { username } = await userOn(page);
  await openEditProfile(page);

  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Profile Tester");
  await page.getByRole("textbox", { name: "Bio" }).fill("Watches everything twice.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  await openProfile(page, username);
  await expect(page.getByText("Profile Tester").first()).toBeVisible();
  await expect(page.getByText("Watches everything twice.")).toBeVisible();

  // The own-profile button opens the same screen.
  await page.getByRole("button", { name: "Edit profile" }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await waitForApp(page);

  const renamed = `${username}x`;
  await page.getByRole("textbox", { name: "Username" }).fill(renamed);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expect(page.getByText(/You can change it again on [A-Z][a-z]+ \d{1,2}\./)).toBeVisible();

  // The old address forwards to the new one.
  await page.goto(`/u/${username}`);
  await expect(page).toHaveURL(new RegExp(`/u/${renamed}$`));

  // A second change inside 30 days is refused with the date.
  await page.goto("/settings/profile");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Username" }).fill(`${username}y`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: /You can change your username again on / }),
  ).toBeVisible();
});

test("a new account can't put a link in its bio", async ({ page }) => {
  await userOn(page);
  await openEditProfile(page);
  await page.getByRole("textbox", { name: "Bio" }).fill("See https://example.com");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Links unlock after you've been here a few days." }),
  ).toBeVisible();
});
