// Recommendations: picks on Home, the bold page, More like this and Hidden from picks.
// Runs against the local stack's seed (supabase/seed.sql): the pool titles The Quiet Ferry
// (On Netflix), Midnight Cartographers, Saltwater Kings and Lantern Season (Not streaming), with
// seeded fingerprints, so the `recs` function builds personal picks without OpenAI.
import { expect, test, type Page } from "@playwright/test";
import {
  AMELIE,
  cleanUpAccounts,
  HARBOR,
  openLogDialog,
  rate,
  waitForApp,
} from "./helpers";

const { userOn } = cleanUpAccounts();

const INTERMISSION = "/movie/900000001-the-long-intermission";

/** The picks section on Home (a region named after its heading). */
function picks(page: Page, heading: string) {
  return page.getByRole("region", { name: heading });
}

/** Logs the title on the current page with a rating. */
async function logIt(page: Page, path: string, stars: number) {
  await page.goto(path);
  const dialog = await openLogDialog(page);
  await rate(page, stars);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: `You rated it ${stars.toFixed(1)}` }),
  ).toBeVisible();
}

test("home_shows_popular_then_hides", async ({ page }) => {
  await userOn(page);
  await waitForApp(page);
  const row = picks(page, "Popular right now");
  await expect(row.getByRole("heading", { name: "Popular right now" })).toBeVisible();
  await expect(
    row.getByText("Rate a few titles you've watched to make these picks personal."),
  ).toBeVisible();
  await expect(row.getByText("Where to watch: data from JustWatch.")).toBeVisible();
  await expect(row.getByRole("link", { name: "Want something bolder?" })).toHaveCount(0);

  const ferry = row.getByRole("group", { name: "The Quiet Ferry" });
  await expect(ferry.getByText("On Netflix")).toBeVisible();
  const lantern = row.getByRole("group", { name: "Lantern Season" });
  await expect(lantern.getByText("Not streaming")).toBeVisible();

  // The card goes at once; wait for the mark to be saved before leaving the page.
  const saved = page.waitForResponse((r) => r.url().includes("/rpc/mark_pick") && r.ok());
  await ferry.getByRole("button", { name: "Not interested in The Quiet Ferry" }).click();
  await expect(row.getByRole("group", { name: "The Quiet Ferry" })).toHaveCount(0);
  await saved;

  await page.goto("/settings/hidden-picks");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Hidden from picks" })).toBeVisible();
  const hidden = page.getByRole("listitem").filter({ hasText: "The Quiet Ferry" });
  await expect(hidden.getByText("Not interested", { exact: true })).toBeVisible();
  await hidden.getByRole("button", { name: "Undo for The Quiet Ferry" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "The Quiet Ferry" })).toHaveCount(0);
  await expect(
    page.getByText(
      "Nothing hidden. Titles you mark Not interested or Already seen show up here.",
    ),
  ).toBeVisible();

  await page.goto("/home");
  await waitForApp(page);
  await expect(
    picks(page, "Popular right now").getByRole("group", { name: "The Quiet Ferry" }),
  ).toBeVisible();
});

test("title_page_more_like_this", async ({ page }) => {
  await page.goto(INTERMISSION);
  await waitForApp(page);
  const row = page.getByRole("region", { name: "More like this" });
  await expect(row.getByRole("heading", { name: "More like this" })).toBeVisible();
  await expect(row.getByRole("button").first()).toHaveAccessibleName(/^The Quiet Ferry/);
});

test("personal_picks_after_rating", async ({ page }) => {
  test.setTimeout(120_000);
  await userOn(page);
  await logIt(page, INTERMISSION, 5);
  await logIt(page, AMELIE, 4.5);
  await logIt(page, HARBOR, 4);

  await page.goto("/home");
  await waitForApp(page);
  const row = picks(page, "Picked for you");
  await expect(row.getByRole("heading", { name: "Picked for you" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    row
      .getByRole("group", { name: "The Quiet Ferry" })
      .getByText("Because you loved The Long Intermission"),
  ).toBeVisible();

  await row.getByRole("link", { name: "Want something bolder?" }).click();
  await expect(page).toHaveURL(/\/for-you$/);
  await expect(page.getByRole("heading", { name: "Something different", level: 1 })).toBeVisible();
  await expect(page.getByText("Where to watch: data from JustWatch.")).toBeVisible();
});

test("for_you_requires_sign_in", async ({ page }) => {
  await page.goto("/for-you");
  await expect(page).toHaveURL(/\/sign-in$/);
});
