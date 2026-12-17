// Where to watch (piece 8): the title-page section, "My streaming services" in Settings, and the
// watchlist's "On my services" filter. Runs against the local seed: The Quiet Ferry streams on
// Netflix and Orbit (Orbit can be picked at sign-up), Lantern Season streams nowhere.
import { expect, test, type Page } from "@playwright/test";
import { cleanUpAccounts, openProfile, waitForApp } from "./helpers";

const { userOn } = cleanUpAccounts();

const QUIET_FERRY = "/movie/900000062-the-quiet-ferry";
const LANTERN_SEASON = "/tv/900000065-lantern-season";

function section(page: Page) {
  return page.getByRole("region", { name: "Where to watch" });
}

/** Picks Orbit on the services screen and saves (someone already set up goes home). */
async function pickOrbit(page: Page) {
  await page.goto("/welcome/services");
  await waitForApp(page);
  await page.getByRole("button", { name: "Orbit" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}

async function addToWatchlist(page: Page, path: string) {
  await page.goto(path);
  await waitForApp(page);
  await page.getByRole("button", { name: "Watchlist", exact: true }).click();
  await expect(page.getByRole("button", { name: "On your watchlist" })).toBeVisible();
}

test("title_page_where_to_watch", async ({ page }) => {
  // Signed out: the plain list, nothing marked as yours.
  await page.goto(QUIET_FERRY);
  await waitForApp(page);
  await expect(section(page).getByText("Streaming on Netflix, Orbit")).toBeVisible();
  await expect(section(page).getByText(/one of your services/)).toHaveCount(0);
  await expect(section(page).getByText("Where to watch: data from JustWatch.")).toBeVisible();

  // Signed in with Orbit: Orbit is marked as yours, Netflix stays in the list.
  await userOn(page);
  await pickOrbit(page);
  await page.goto(QUIET_FERRY);
  await waitForApp(page);
  await expect(section(page).getByText("On Orbit · one of your services")).toBeVisible();
  await expect(section(page).getByText("Streaming on Netflix")).toBeVisible();
});

test("not_streaming", async ({ page }) => {
  await page.goto(LANTERN_SEASON);
  await waitForApp(page);
  await expect(section(page).getByText("Not streaming right now.")).toBeVisible();
});

test("settings_link", async ({ page }) => {
  await userOn(page);
  await page.goto("/settings/account");
  await waitForApp(page);
  await page.getByRole("link", { name: "My streaming services" }).click();
  await expect(page.getByRole("heading", { name: "Which services do you have?" })).toBeVisible();
  await waitForApp(page);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test("watchlist_filter", async ({ page }) => {
  const me = await userOn(page);
  await addToWatchlist(page, QUIET_FERRY);
  await addToWatchlist(page, LANTERN_SEASON);

  // No services yet: the filter points to the services screen.
  await openProfile(page, me.username, "watchlist");
  await page.getByRole("button", { name: "On my services" }).click();
  await expect(page.getByText("Pick your streaming services to use this filter.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Pick services" })).toBeVisible();

  // With Orbit: only The Quiet Ferry is left.
  await pickOrbit(page);
  await openProfile(page, me.username, "watchlist");
  await expect(page.getByRole("link", { name: "Lantern Season" })).toBeVisible();
  await page.getByRole("button", { name: "On my services" }).click();
  await expect(page.getByRole("link", { name: "The Quiet Ferry" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Lantern Season" })).toHaveCount(0);

  // Off again: everything is back.
  await page.getByRole("button", { name: "On my services" }).click();
  await expect(page.getByRole("link", { name: "Lantern Season" })).toBeVisible();
});
