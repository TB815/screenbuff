import { expect, test } from "@playwright/test";
import {
  claim,
  deleteAccount,
  newEmail,
  random,
  signInWithCode,
  skipSetup,
  waitForApp,
} from "./helpers";

test("onboarding-flow", async ({ page }) => {
  const username = `e2e_${random()}`;
  await signInWithCode(page, newEmail());
  await claim(page, username);

  await expect(page).toHaveURL(/\/welcome\/favorites$/);
  await expect(page.getByRole("heading", { name: "Pick a few favorites" })).toBeVisible();
  // Setup isn't finished yet, so Home sends you back to it.
  await page.goto("/home");
  await expect(page).toHaveURL(/\/welcome\/favorites$/);

  await page.getByRole("searchbox", { name: "Search movies and shows" }).fill("intermission");
  await page.getByRole("button", { name: /^The Long Intermission/ }).click();
  await expect(page.getByRole("button", { name: /^The Long Intermission/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();

  await expect(page).toHaveURL(/\/welcome\/services$/);
  await expect(page.getByRole("heading", { name: "Which services do you have?" })).toBeVisible();
  // A full page load: wait for React before pressing anything.
  await waitForApp(page);
  await page.getByRole("button", { name: "Lantern+" }).click();
  await expect(page.getByRole("button", { name: "Lantern+" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\/import/);
  await expect(page.getByRole("heading", { name: "Coming from Letterboxd?" })).toBeVisible();
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/home$/);

  await page.goto(`/u/${username}`);
  const movies = page.getByRole("region", { name: "Five favorite movies" });
  await expect(movies.getByRole("link", { name: /The Long Intermission/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit" })).toBeVisible();

  await deleteAccount(page);
});

test("onboarding-skip", async ({ page }) => {
  await signInWithCode(page, newEmail());
  await claim(page, `e2e_${random()}`);
  await skipSetup(page);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { name: "What did you watch?" })).toBeVisible();
  // Coming back later to change services, Done goes home, not on to the import step again.
  await page.goto("/welcome/services");
  await expect(page.getByRole("heading", { name: "Which services do you have?" })).toBeVisible();
  await waitForApp(page);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await deleteAccount(page);
});
