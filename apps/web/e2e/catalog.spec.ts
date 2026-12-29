import { expect, test } from "@playwright/test";

// Runs against the local stack's seed fixtures (supabase/seed.sql): The Long Intermission
// (movie 900000001), Harbor Lights (tv 900000002), Amélie Rêve (movie 900000003), Midnight
// Cartographers (movie 900000064) and the director Dana Okafor (person 900000010). None of these need
// TMDB.

const INTERMISSION = "/movie/900000001-the-long-intermission";
/** Only title-page-signed-out uses this one: it must have no ratings, so no web test may rate it. */
const UNRATED = "/movie/900000064-midnight-cartographers";
const ATTRIBUTION = "This product uses the TMDB API but is not endorsed or certified by TMDB.";

test("search-finds-show", async ({ page }) => {
  await page.goto("/search");
  await page.getByRole("searchbox", { name: "Search movies, shows and people" }).fill("harbr");
  const result = page.getByRole("link", { name: /Harbor Lights/ });
  await expect(result).toBeVisible();
  // The query lives in the URL, so the results can be shared or reloaded.
  await expect(page).toHaveURL(/\/search\?q=harbr$/);
  await result.click();
  await expect(page).toHaveURL(/\/tv\/900000002-harbor-lights$/);
  await expect(page.getByRole("heading", { name: "Harbor Lights", level: 1 })).toBeVisible();
});

test("search-accents", async ({ page }) => {
  await page.goto("/search?q=amelie");
  await expect(page.getByRole("link", { name: /Amélie Rêve/ })).toBeVisible();
});

test("search-no-results", async ({ page }) => {
  await page.goto("/search?q=zzqxjvw");
  await expect(page.getByText("Nothing yet. Try a different spelling?")).toBeVisible();
});

test("wrong-slug-redirects", async ({ page }) => {
  await page.goto("/movie/900000001-oops");
  await expect(page).toHaveURL(new RegExp(`${INTERMISSION}$`));
});

test("unknown-title-404", async ({ page }) => {
  await page.goto("/movie/999999999-nope");
  // With a TMDB token this is "not found"; without one, ensure_title can't check and says so.
  await expect(
    page.getByText(
      /We couldn't find that one\.|We couldn't load this right now\. Try again in a minute\./,
    ),
  ).toBeVisible();
});

test("title-page-signed-out", async ({ page }) => {
  await page.goto(UNRATED);
  await expect(page).toHaveTitle("Midnight Cartographers (2025) · Screenbuff");
  await expect(
    page.getByRole("heading", { name: "Midnight Cartographers", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("Community rating")).toBeVisible();
  await expect(page.getByText("No ratings yet")).toBeVisible();
  await page.getByRole("button", { name: "Log it" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("show-page-tabs", async ({ page }) => {
  await page.goto("/tv/900000002-harbor-lights");
  const tabs = page.getByRole("tablist");
  await expect(tabs.getByRole("tab", { name: "Reviews" })).toBeVisible();
  await expect(tabs.getByRole("tab", { name: "Episodes" })).toBeVisible();
  await tabs.getByRole("tab", { name: "Cast" }).click();
  await expect(tabs.getByRole("tab", { name: "Cast" })).toHaveAttribute("aria-selected", "true");
});

test("person-page", async ({ page }) => {
  await page.goto("/person/900000010-dana-okafor");
  await expect(page.getByRole("heading", { name: "Dana Okafor", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /The Long Intermission/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Amélie Rêve/ })).toBeVisible();
});

test("attribution-visible", async ({ page }) => {
  await page.goto(INTERMISSION);
  await expect(page.getByRole("contentinfo")).toContainText(ATTRIBUTION);
});
