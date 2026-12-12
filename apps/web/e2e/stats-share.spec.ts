// The Stats tab, Wrapped and the share sheet. Accounts come from the sign-up screens (cleaned up
// after each test); their logs are made straight through the database API, which is much quicker.
// The clock is the real one, so the Wrapped tests only rely on rules that hold on any day: past
// years always open, and "this year" opens from 1 December (US Eastern) for everyone but staff.
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  AMELIE_TMDB,
  apiAs,
  deleteLog,
  HARBOR_TMDB,
  INTERMISSION_TMDB,
  logTitle,
  setDisplayName,
  setPrivate,
  titleId,
} from "./api";
import { cleanUpAccounts, openProfile, requestCode, waitForApp } from "./helpers";
import { waitForCode } from "./mailpit";

const { userOn, otherUser } = cleanUpAccounts();

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://screenbuff.vercel.app").replace(
  /\/+$/,
  "",
);
const THIS_YEAR = new Date().getFullYear();
const LAST_YEAR = THIS_YEAR - 1;

/** Today in US Eastern, as YYYY-MM-DD (the database's own clock for Wrapped). */
function easternToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}
const THIS_YEAR_OPEN = easternToday() >= `${new Date().getFullYear()}-12-01`;

/** A tile's number: the text right next to its label. */
async function tile(page: Page, label: string): Promise<string> {
  const text = await page.getByText(label, { exact: true }).locator("..").innerText();
  return text.split("\n")[0]!.trim();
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

/** Taps Next until the last slide's button shows, then returns how many slides it took. */
async function playToTheEnd(page: Page) {
  const next = page.getByRole("button", { name: "Next" });
  const share = page.getByRole("button", { name: "Share your Wrapped" });
  let slides = 1;
  while (!(await share.isVisible()) && slides < 8) {
    await next.click();
    slides += 1;
  }
  await expect(share).toBeVisible();
  return slides;
}

test("stats_tab_own_profile", async ({ page }) => {
  const me = await userOn(page);
  const { db } = { db: await apiAs(page.context()) };
  await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
  });
  await openProfile(page, me.username);
  await page.getByRole("tab", { name: "Stats" }).click();
  await expect(page).toHaveURL(/tab=stats/);
  await expect(page.getByText("Films", { exact: true })).toBeVisible();
  await expect(page.getByText("Watched", { exact: true })).toBeVisible();
  await expect(page.getByText("How you rate")).toBeVisible();
  expect(await tile(page, "Films")).toBe("1");
});

test("stats_tab_someone_elses_profile", async ({ page, browser }) => {
  const a = await userOn(page);
  const owner = await apiAs(page.context());
  await setDisplayName(owner, "Dana Okafor");
  await logTitle(owner, {
    titleId: await titleId(owner, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
  });
  const b = await otherUser(browser);
  await openProfile(b.page, a.username, "stats");
  await expect(b.page.getByText("How Dana rates")).toBeVisible();
  await expect(b.page.getByText("How you rate")).toHaveCount(0);
  // Someone else's profile never offers their Wrapped.
  await expect(b.page.getByRole("button", { name: /Wrapped/ })).toHaveCount(0);
});

test("stats_tab_private_profile_stays_private", async ({ page, browser }) => {
  const a = await userOn(page);
  const owner = await apiAs(page.context());
  await logTitle(owner, {
    titleId: await titleId(owner, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
  });
  await setPrivate(owner, true);
  const b = await otherUser(browser);
  await openProfile(b.page, a.username, "stats");
  await expect(b.page.getByText("This account is private.")).toBeVisible();
  await expect(b.page.getByText("Films", { exact: true })).toHaveCount(0);
  await expect(b.page.getByText("Watched", { exact: true })).toHaveCount(0);
});

test("stats_year_picker_changes_the_numbers", async ({ page }) => {
  const me = await userOn(page);
  const db = await apiAs(page.context());
  await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
    watchedOn: `${LAST_YEAR}-06-15`,
  });
  await logTitle(db, {
    titleId: await titleId(db, "movie", INTERMISSION_TMDB),
    kind: "movie",
    review: null,
    watchedOn: `${THIS_YEAR}-01-01`,
  });
  await openProfile(page, me.username, "stats");
  expect(await tile(page, "Films")).toBe("2");
  await expect(page.getByText("Month by month")).toHaveCount(0);
  await page.getByRole("button", { name: String(LAST_YEAR), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`year=${LAST_YEAR}`));
  await expect(page.getByRole("button", { name: String(LAST_YEAR), exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(() => tile(page, "Films")).toBe("1");
  await expect(page.getByText("Month by month")).toBeVisible();
  await page.getByRole("button", { name: "All time" }).click();
  await expect.poll(() => tile(page, "Films")).toBe("2");
});

test("stats_nothing_logged_yet", async ({ page }) => {
  const me = await userOn(page);
  await openProfile(page, me.username, "stats");
  await expect(page.getByText("Nothing logged yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Wrapped/ })).toHaveCount(0);
});

test("wrapped_plays_for_a_past_year_and_shares", async ({ page }) => {
  const me = await userOn(page);
  const db = await apiAs(page.context());
  await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
    watchedOn: `${LAST_YEAR}-06-15`,
  });
  await openProfile(page, me.username, "stats");
  const entry = page.getByRole("button", { name: `Play your ${LAST_YEAR} Wrapped` });
  await entry.click();
  await expect(page).toHaveURL(new RegExp(`/wrapped/${LAST_YEAR}$`));
  await expect(page.getByText(`Your ${LAST_YEAR}`)).toBeVisible();

  // Keyboard: the arrow keys move between slides.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Time in the dark")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(`Your ${LAST_YEAR}`)).toBeVisible();

  await playToTheEnd(page);
  await page.getByRole("button", { name: "Share your Wrapped" }).click();
  const sheet = page.getByRole("dialog", { name: "Share card" });
  await expect(sheet).toBeVisible();
  // The card of the slide on screen (the last one), drawn by this site.
  await expect(sheet.locator("img")).toHaveAttribute(
    "src",
    /\/card\/wrapped\/\d+\/\d+\?shape=story/,
  );
  // Escape closes only the sheet; the player stays.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Share your Wrapped" })).toBeVisible();
  // Escape again leaves Wrapped, back on the Stats tab with the entry card focused.
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/u/${me.username}\\?tab=stats`));
  await expect(entry).toBeFocused();
});

test("wrapped_for_a_year_with_nothing_goes_back_to_stats", async ({ page }) => {
  const me = await userOn(page);
  for (const year of [1999, THIS_YEAR + 1]) {
    await page.goto(`/wrapped/${year}`);
    await expect(page).toHaveURL(new RegExp(`/u/${me.username}\\?tab=stats`));
    await expect(
      page.getByText("Films", { exact: true }).or(page.getByText("Nothing logged yet.")),
    ).toBeVisible();
  }
});

test("wrapped_needs_a_sign_in", async ({ page }) => {
  await page.goto(`/wrapped/${LAST_YEAR}`);
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("wrapped_this_year_opens_on_1_december_for_everyone_else", async ({ page }) => {
  const me = await userOn(page);
  const db = await apiAs(page.context());
  await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
    watchedOn: `${THIS_YEAR}-01-01`,
  });
  await openProfile(page, me.username, "stats");
  const entry = page.getByRole("button", { name: `Play your ${THIS_YEAR} Wrapped` });
  if (THIS_YEAR_OPEN) await expect(entry).toBeVisible();
  else {
    await expect(entry).toHaveCount(0);
    // Opening the address by hand sends them back to Stats.
    await page.goto(`/wrapped/${THIS_YEAR}`);
    await expect(page).toHaveURL(new RegExp(`/u/${me.username}\\?tab=stats`));
  }
});

test("wrapped_staff_can_open_this_year_early", async ({ browser }) => {
  const staff = await staffWindow(browser);
  const db = await apiAs(staff.context);
  const logId = await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: null,
    watchedOn: `${THIS_YEAR}-01-01`,
  });
  try {
    await openProfile(staff.page, "staffer", "stats");
    await staff.page.getByRole("button", { name: `Play your ${THIS_YEAR} Wrapped` }).click();
    await expect(staff.page.getByText(`Your ${THIS_YEAR}`)).toBeVisible();
    const slides = await playToTheEnd(staff.page);
    expect(slides).toBeGreaterThanOrEqual(3);
    await expect(staff.page.getByText("encore")).toBeVisible();
    await expect(staff.page.getByRole("button", { name: "Share your Wrapped" })).toBeVisible();
  } finally {
    await deleteLog(db, logId);
    await staff.context.close();
  }
});

test("share_sheet_on_a_review", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await userOn(page);
  const db = await apiAs(page.context());
  const logId = await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: "Lovely and a little odd.",
  });
  await page.goto(`/review/${logId}`);
  await waitForApp(page);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Share card" });
  await expect(sheet).toBeVisible();

  const preview = sheet.locator("img");
  await expect(preview).toHaveAttribute("src", new RegExp(`/card/review/${logId}\\?shape=story`));
  await expect
    .poll(() => preview.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);

  await sheet.getByRole("button", { name: "Square" }).click();
  await expect(preview).toHaveAttribute("src", new RegExp(`/card/review/${logId}\\?shape=square`));

  await sheet.getByRole("button", { name: "Copy link" }).click();
  await expect(sheet.getByRole("status")).toContainText("Link copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(`${SITE_URL}/review/${logId}`);

  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  // The sheet hands focus back to the Share button.
  await expect(page.getByRole("button", { name: "Share", exact: true })).toBeFocused();
});

test("share_sheet_downloads_the_image", async ({ page }) => {
  await userOn(page);
  const db = await apiAs(page.context());
  const logId = await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: "Worth the trip.",
  });
  await page.goto(`/review/${logId}`);
  await waitForApp(page);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Share card" });
  const download = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Download image" }).click();
  expect((await download).suggestedFilename()).toBe("screenbuff-review.png");
});

test("share_buttons_on_lists_favorites_and_top5", async ({ page }) => {
  const me = await userOn(page);
  const db = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  await logTitle(db, { titleId: amelie, kind: "movie", review: null });
  const listId = (
    await db.rpc("create_list", { p_name: "Share me", p_ranked: false, p_collaborative: false })
  ).data;
  await db.rpc("add_to_list", { p_list_id: listId, p_title_id: amelie });
  await db.rpc("save_favorites", { p_media_type: "movie", p_title_ids: [amelie] });

  await page.goto(`/list/${listId}`);
  await waitForApp(page);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Share card" }).locator("img")).toHaveAttribute(
    "src",
    new RegExp(`/card/list/${listId}\\?shape=story`),
  );
  await page.keyboard.press("Escape");

  await openProfile(page, me.username);
  await page.getByRole("button", { name: "Share favorite movies" }).click();
  await expect(page.getByRole("dialog", { name: "Share card" }).locator("img")).toHaveAttribute(
    "src",
    new RegExp(`/card/favorites/${me.username}/movie\\?shape=story`),
  );
});

test("share_top5_on_a_show", async ({ page }) => {
  await userOn(page);
  const db = await apiAs(page.context());
  const harbor = await titleId(db, "tv", HARBOR_TMDB);
  const logId = await logTitle(db, { titleId: harbor, kind: "show", review: null });
  const episodes = (
    await db.from("episodes").select("id").eq("title_id", harbor).order("id").limit(2)
  ).data as { id: number }[];
  await db.rpc("save_top5", {
    p_title_id: harbor,
    p_picks: episodes.map((e) => ({ episode_id: e.id, note: null })),
  });
  await page.goto("/tv/900000002-harbor-lights");
  await waitForApp(page);
  await page.getByRole("button", { name: "Share your Top 5" }).click();
  await expect(page.getByRole("dialog", { name: "Share card" }).locator("img")).toHaveAttribute(
    "src",
    new RegExp(`/card/top5/${logId}\\?shape=story`),
  );
});
