import { expect, test, type Page } from "@playwright/test";
import {
  AMELIE,
  deleteAccount,
  HARBOR,
  newUserAtHome,
  openLogDialog,
  random,
  rate,
  secondUser,
} from "./helpers";

/** The community card's "N ratings" as a number (0 for "No ratings yet"). */
async function ratingCount(page: Page): Promise<number> {
  const card = page.getByRole("group", { name: "Community rating" });
  const text = await card.getByText(/^(No ratings yet|[\d,]+ ratings?)$/).textContent();
  const match = /([\d,]+)/.exec(text ?? "");
  return match ? Number(match[1]!.replace(/,/g, "")) : 0;
}

/** Logs the title on the current page with a rating and, optionally, a review. */
async function logIt(page: Page, stars: number, review?: string, spoilers = false) {
  const dialog = await openLogDialog(page);
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await rate(page, stars);
  if (review) {
    await dialog.getByRole("textbox", { name: "Review" }).fill(review);
    if (spoilers) await dialog.getByRole("switch", { name: "Contains spoilers" }).click();
  }
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: `You rated it ${stars.toFixed(1)}` }),
  ).toBeVisible();
}

function reviewBy(page: Page, username: string) {
  return page.getByRole("article").filter({ hasText: `@${username}` });
}

test("log-movie-rating-only", async ({ page }) => {
  await newUserAtHome(page);
  await page.goto(AMELIE);
  const before = await ratingCount(page);
  await logIt(page, 4.5);
  await expect.poll(() => ratingCount(page)).toBe(before + 1);
  await deleteAccount(page);
});

// People rate with the mouse, not the arrow keys: a click on the stars must set the rating, fill
// the stars in gold right where they are, and unlock Save. (Both broke on the web once.)
test("rate-with-mouse-click", async ({ page }) => {
  await newUserAtHome(page);
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  const slider = page.getByRole("slider", { name: "Your rating" });
  const box = (await slider.boundingBox())!;
  // 79% of the way across is the right half of the fourth star: 4.0.
  await page.mouse.click(box.x + box.width * 0.79, box.y + box.height / 2);
  await expect(slider).toHaveAttribute("aria-valuenow", "4");
  // Each gold star sits exactly on top of its grey star (not piled up somewhere else).
  const stars = await slider.evaluate((el) => {
    const svgs = [...el.querySelectorAll("svg")];
    const greyFill = svgs[0]!.getAttribute("fill"); // the first star's empty (grey) layer
    const left = (s: Element) => Math.round(s.getBoundingClientRect().left);
    const grey = svgs.filter((s) => s.getAttribute("fill") === greyFill).map(left);
    const gold = svgs.filter((s) => s.getAttribute("fill") !== greyFill).map(left);
    return { gold: gold.length, onTop: gold.every((x) => grey.includes(x)) };
  });
  expect(stars).toEqual({ gold: 4, onTop: true });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "You rated it 4.0" })).toBeVisible();
  await deleteAccount(page);
});

test("log-review-with-spoiler", async ({ page, browser }) => {
  const a = await newUserAtHome(page);
  await page.goto(AMELIE);
  const text = `The ending is a dream within a dream ${random()}`;
  await logIt(page, 4, text, true);

  const b = await secondUser(browser);
  await b.page.goto(AMELIE);
  const review = reviewBy(b.page, a.username);
  await expect(
    review.getByRole("button", { name: "Contains spoilers. Tap to show." }),
  ).toBeVisible();
  await expect(review.getByText(text)).toHaveCount(0);
  await review.getByRole("button", { name: "Contains spoilers. Tap to show." }).click();
  await expect(review.getByText(text)).toBeVisible();

  await deleteAccount(b.page);
  await b.context.close();
  await deleteAccount(page);
});

test("show-review-then-top5", async ({ page }) => {
  await newUserAtHome(page);
  await page.goto(HARBOR);
  const dialog = await openLogDialog(page);
  await expect(dialog.getByRole("combobox", { name: "Watched through season" })).toBeVisible();
  await rate(page, 4);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const tip = page.getByRole("note").filter({ hasText: "Pick your Top 5" });
  await expect(tip).toContainText(
    "You just rated a show. Rank your five favorite episodes and see how fans voted.",
  );

  await page.getByRole("button", { name: "Pick your Top 5" }).click();
  const top5 = page.getByRole("dialog", { name: "Your Top 5" });
  for (const episode of ["S2 E3", "S2 E5"]) {
    await top5.getByRole("button", { name: /^Pick your number \d$/ }).click();
    await top5.getByRole("tab", { name: "Season 2" }).click();
    await top5.getByRole("button", { name: new RegExp(`^${episode},`) }).click();
  }
  await top5.getByRole("button", { name: "Move Episode 5 up" }).click();
  await top5.getByRole("button", { name: "Save Top 5" }).click();
  await expect(top5).toBeHidden();

  const best = page.getByRole("region", { name: "Best episodes, Harbor Lights" });
  await expect(best).toContainText("S2 E3");
  await expect(best).toContainText("S2 E5");
  const mine = page.getByRole("region", { name: "Top 5 episodes, Harbor Lights" });
  await expect(mine.getByText(/^S\d E\d$/)).toHaveText(["S2 E5", "S2 E3"]);

  await deleteAccount(page);
});

test("edit-show-review", async ({ page }) => {
  const me = await newUserAtHome(page);
  await page.goto(HARBOR);
  const text = `Foggy and warm ${random()}`;
  await logIt(page, 4, text);

  const dialog = await openLogDialog(page, "You rated it 4.0");
  await expect(dialog.getByRole("textbox", { name: "Review" })).toHaveValue(text);
  await rate(page, 3);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "You rated it 3.0" })).toBeVisible();
  await expect(reviewBy(page, me.username)).toHaveCount(1);
  await page.reload();
  await expect(reviewBy(page, me.username)).toHaveCount(1);

  await deleteAccount(page);
});

test("like-review", async ({ page, browser }) => {
  const a = await newUserAtHome(page);
  await page.goto(AMELIE);
  await logIt(page, 3.5, `Sweet, a little long ${random()}`);
  await expect(reviewBy(page, a.username)).toBeVisible();
  await expect(reviewBy(page, a.username).getByRole("button", { name: "Like" })).toHaveCount(0);

  const b = await secondUser(browser);
  await b.page.goto(AMELIE);
  const like = reviewBy(b.page, a.username).getByRole("button", { name: "Like" });
  // The heart fills straight away; wait for the save itself before reloading.
  const saved = b.page.waitForResponse(
    (r) => r.url().includes("/rest/v1/review_likes") && r.request().method() === "POST",
  );
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  expect((await saved).ok()).toBe(true);
  await expect(like).toHaveText("1");
  await b.page.reload();
  await expect(reviewBy(b.page, a.username).getByRole("button", { name: "Like" })).toHaveText("1");

  await deleteAccount(b.page);
  await b.context.close();
  await deleteAccount(page);
});

test("diary-lists-logs", async ({ page }) => {
  const me = await newUserAtHome(page);
  await page.goto(AMELIE);
  await logIt(page, 4);
  await page.goto(HARBOR);
  await logIt(page, 3);

  await page.goto(`/u/${me.username}?tab=diary`);
  const month = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const section = page.getByRole("region", { name: month });
  await expect(section.getByRole("heading", { name: month })).toBeVisible();
  await expect(section.getByRole("button", { name: /^Amélie Rêve, film/ })).toBeVisible();
  await expect(section.getByRole("button", { name: /^Harbor Lights, TV/ })).toBeVisible();

  await deleteAccount(page);
});

test("episode-check-off", async ({ page }) => {
  const me = await newUserAtHome(page);
  await page.goto(HARBOR);
  await page.getByRole("tab", { name: "Episodes" }).click();
  const pilot = page.getByRole("checkbox", { name: "Watched S1 E1, Episode 1" });
  await pilot.click();
  await expect(pilot).toHaveAttribute("aria-checked", "true");
  const season2 = page.getByRole("region", { name: "Season 2" });
  await season2.getByRole("button", { name: "Mark season watched" }).click();
  await expect(season2.getByRole("checkbox", { checked: true })).toHaveCount(6);

  await page.reload();
  await page.getByRole("tab", { name: "Episodes" }).click();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(7);
  await expect(page.getByRole("button", { name: "Log it" })).toBeVisible();

  // Season reviews are optional and open the same dialog.
  await season2.getByRole("button", { name: "Review this season" }).click();
  await expect(page.getByRole("dialog", { name: "What did you think?" })).toContainText("Season 2");
  await page.getByRole("button", { name: "Close" }).click();

  // Checking episodes off never adds to the diary.
  await page.goto(`/u/${me.username}?tab=diary`);
  await expect(page.getByText("Nothing logged yet")).toBeVisible();

  await deleteAccount(page);
});
