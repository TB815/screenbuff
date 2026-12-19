// The feature board (/ideas). Ideas outlive the account that suggested them, so every idea a test
// makes is taken off the board again afterwards, by the seeded staff account.
import { expect, test, type Page } from "@playwright/test";
import { apiAs, must, SEED_STAFF, seedDb, seedWindow } from "./api";
import { cleanUpAccounts, random, waitForApp } from "./helpers";

const { userOn, otherUser } = cleanUpAccounts();
const SEEDED = "Showtimes near me";

const made: number[] = [];
test.afterEach(async () => {
  if (made.length === 0) return;
  const staff = await seedDb(SEED_STAFF);
  for (const id of made.splice(0)) must(await staff.rpc("staff_remove_idea", { p_id: id }));
});

async function openBoard(page: Page, query = "") {
  await page.goto(`/ideas${query}`);
  await waitForApp(page);
}

/** Suggests an idea straight through the database API, and returns its id. */
async function suggest(page: Page, title: string, details: string | null = null): Promise<number> {
  const db = await apiAs(page.context());
  const id = must(await db.rpc("suggest_idea", { p_title: title, p_body: details })) as number;
  made.push(id);
  return id;
}

/** Remembers an idea made through the form, from its link. */
async function remember(page: Page, title: string): Promise<number> {
  const href = await page.getByRole("link", { name: title }).getAttribute("href");
  const id = Number(/^\/ideas\/(\d+)$/.exec(href ?? "")?.[1]);
  made.push(id);
  return id;
}

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

test("ideas_board", async ({ page, browser }) => {
  // Signed out: the board can be read, but voting and suggesting lead to sign-in.
  const visitor = await (await browser.newContext()).newPage();
  await openBoard(visitor);
  await expect(visitor).toHaveTitle("Ideas · Screenbuff");
  await expect(visitor.getByRole("heading", { name: "Ideas for Screenbuff" })).toBeVisible();
  await expect(visitor.getByRole("link", { name: SEEDED })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Ideas", exact: true })).toBeVisible();
  await visitor.getByRole("button", { name: `Vote for ${SEEDED}` }).click();
  await expect(visitor).toHaveURL(/\/sign-in$/);
  await openBoard(visitor);
  await visitor.getByRole("button", { name: "Suggest an idea" }).click();
  await expect(visitor).toHaveURL(/\/sign-in$/);
  await visitor.context().close();

  // Signed in: suggest one. It shows on New with your own vote.
  const me = await userOn(page);
  await openBoard(page);
  const title = `A light mode ${random()}`;
  await page.getByRole("button", { name: "Suggest an idea" }).click();
  const dialog = page.getByRole("dialog", { name: "Suggest an idea" });
  await dialog.getByRole("textbox", { name: "Idea" }).fill(title);
  await dialog.getByRole("textbox", { name: "Details" }).fill("For reading in the sun.");
  await dialog.getByRole("button", { name: "Suggest an idea" }).click();
  await expect(dialog).toBeHidden();
  await expect(tab(page, "New")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  const id = await remember(page, title);
  const mine = page.getByRole("listitem").filter({ hasText: title });
  await expect(mine.getByText(`@${me.username}`)).toBeVisible();
  await expect(mine.getByText("Under review")).toBeVisible();
  await expect(mine.getByRole("group", { name: "1 vote" })).toBeVisible();

  // Take the vote back, and vote again; it's saved.
  await mine.getByRole("button", { name: `Remove your vote for ${title}` }).click();
  await expect(mine.getByRole("group", { name: "0 votes" })).toBeVisible();
  const voteAgain = mine.getByRole("button", { name: `Vote for ${title}` });
  // Presses are ignored while the last one is being saved.
  await expect(voteAgain).not.toHaveAttribute("aria-disabled", "true");
  await voteAgain.click();
  await expect(mine.getByRole("group", { name: "1 vote" })).toBeVisible();
  await expect(
    mine.getByRole("button", { name: `Remove your vote for ${title}` }),
  ).not.toHaveAttribute("aria-disabled", "true");

  // The idea's own page, where someone else votes too.
  const b = await otherUser(browser);
  await b.page.goto(`/ideas/${id}`);
  await waitForApp(b.page);
  await expect(b.page.getByRole("heading", { name: title })).toBeVisible();
  await expect(b.page.getByText("For reading in the sun.")).toBeVisible();
  await expect(b.page.getByRole("button", { name: "Set status" })).toHaveCount(0);
  await b.page.getByRole("button", { name: `Vote for ${title}` }).click();
  await expect(b.page.getByRole("group", { name: "2 votes" })).toBeVisible();
  // Saved, not just shown.
  await expect(
    b.page.getByRole("button", { name: `Remove your vote for ${title}` }),
  ).not.toHaveAttribute("aria-disabled", "true");
  await b.page.reload();
  await expect(b.page.getByRole("group", { name: "2 votes" })).toBeVisible();

  // Top and Shipped. Coming back to a tab's address opens that tab.
  await tab(page, "Top").click();
  await expect(page).toHaveURL(/\/ideas$/);
  await expect(page.getByRole("link", { name: SEEDED })).toBeVisible();
  await tab(page, "Shipped").click();
  await expect(page).toHaveURL(/\/ideas\?tab=shipped$/);
  await expect(page.getByRole("link", { name: SEEDED })).toHaveCount(0);
  await page.reload();
  await expect(tab(page, "Shipped")).toHaveAttribute("aria-selected", "true");
});

// Back can bring the board out of memory just as it was first sent: it must catch up.
test("ideas_board_survives_back", async ({ page, browser }) => {
  await userOn(page);
  const title = `Back to the board ${random()}`;
  await suggest((await otherUser(browser)).page, title);
  await openBoard(page);
  await tab(page, "New").click();
  await page.getByRole("button", { name: `Vote for ${title}` }).click();
  await expect(page.getByRole("button", { name: `Remove your vote for ${title}` })).toBeVisible();

  async function backToTheBoard() {
    await page.goBack();
    await expect(page).toHaveURL(/\/ideas\?tab=new$/);
    await expect(tab(page, "New")).toHaveAttribute("aria-selected", "true");
    const row = page.getByRole("listitem").filter({ hasText: title });
    await expect(row.getByRole("group", { name: "2 votes" })).toBeVisible();
    await expect(row.getByRole("button", { name: `Remove your vote for ${title}` })).toBeVisible();
  }
  // Through the menu, which keeps the old page in memory.
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What did you watch?" })).toBeVisible();
  await backToTheBoard();
  // Through the idea itself, which loads a whole new page.
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await backToTheBoard();
});

test("ideas_late_answers_and_failures", async ({ page }) => {
  await userOn(page);
  await openBoard(page);
  const late = { body: null, status: "under_review", votes: 1, voted: false, is_team: true };
  let answered = false;
  await page.route("**/rest/v1/rpc/list_ideas*", async (route) => {
    const asked = (route.request().postDataJSON() as { p_tab: string }).p_tab;
    if (asked === "planned") return route.fulfill({ json: [] });
    if (asked === "shipped") return route.fulfill({ status: 500, json: { message: "boom" } });
    if (asked !== "new") return route.continue();
    await new Promise((done) => setTimeout(done, 1500));
    await route.fulfill({
      json: [
        {
          ...late,
          id: 999_999,
          title: "A late answer",
          author_username: null,
          author_supporter: false,
          created_at: "2026-12-18T00:00:00Z",
        },
      ],
    });
    answered = true;
  });

  // New answers slowly; by then we're back on Top, which must stay put.
  await tab(page, "New").click();
  await tab(page, "Top").click();
  await expect(page.getByRole("link", { name: SEEDED })).toBeVisible();
  await expect.poll(() => answered).toBe(true);
  await page.waitForTimeout(200);
  await expect(page.getByRole("link", { name: "A late answer" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: SEEDED })).toBeVisible();

  await tab(page, "Planned").click();
  await expect(page.getByText("No ideas here yet.")).toBeVisible();
  await tab(page, "Shipped").click();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't load" })).toBeVisible();

  // A vote that fails goes back to how it was, and says so.
  await tab(page, "Top").click();
  await page.route("**/rest/v1/rpc/vote_idea*", (route) =>
    route.fulfill({ status: 500, json: { message: "boom" } }),
  );
  await page.getByRole("button", { name: `Vote for ${SEEDED}` }).click();
  await expect(page.getByText("Something went wrong. Try again.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Vote for ${SEEDED}` })).toBeVisible();
});

test("idea_limits", async ({ page }) => {
  await userOn(page);
  for (const n of [1, 2, 3]) await suggest(page, `Idea ${n} ${random()}`);
  await openBoard(page);
  await page.getByRole("button", { name: "Suggest an idea" }).click();
  const dialog = page.getByRole("dialog", { name: "Suggest an idea" });
  await dialog.getByRole("textbox", { name: "Idea" }).fill("One too many");
  await dialog.getByRole("button", { name: "Suggest an idea" }).click();
  await expect(dialog.getByText("You can suggest 3 ideas a day.")).toBeVisible();
  // What they wrote is still there.
  await expect(dialog.getByRole("textbox", { name: "Idea" })).toHaveValue("One too many");
});

test("staff_idea_controls", async ({ page, browser }) => {
  await userOn(page);
  const keep = `Dark posters ${random()}`;
  const extra = `Darker posters ${random()}`;
  const keepId = await suggest(page, keep);
  const extraId = await suggest(page, extra);

  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await staff.page.goto("/admin");
    await waitForApp(staff.page);
    await expect(staff.page.getByText(/^Supporters: \d+$/)).toBeVisible();
    await expect(staff.page.getByText(/^Ideas under review: \d+$/)).toBeVisible();

    // Set status.
    await staff.page.goto(`/ideas/${keepId}`);
    await waitForApp(staff.page);
    await staff.page.getByRole("button", { name: "Set status" }).click();
    await staff.page
      .getByRole("dialog", { name: "Set status" })
      .getByRole("radio", { name: "Planned" })
      .click();
    await expect(staff.page.getByRole("dialog")).toHaveCount(0);
    await expect(staff.page.getByText("Planned", { exact: true })).toBeVisible();
    await openBoard(page, "?tab=planned");
    await expect(page.getByRole("link", { name: keep })).toBeVisible();

    // Remove, then Undo.
    await staff.page.getByRole("button", { name: "Remove idea" }).click();
    await expect(staff.page.getByRole("button", { name: "Undo" })).toBeVisible();
    expect((await page.goto(`/ideas/${keepId}`))?.status()).toBe(404);
    await staff.page.getByRole("button", { name: "Undo" }).click();
    await expect(staff.page.getByRole("button", { name: "Remove idea" })).toBeVisible();
    expect((await page.goto(`/ideas/${keepId}`))?.status()).toBe(200);

    // Merge. The old link leads to the idea it became.
    await staff.page.goto(`/ideas/${extraId}`);
    await waitForApp(staff.page);
    await staff.page.getByRole("button", { name: "Merge into…" }).click();
    const merge = staff.page.getByRole("dialog", { name: "Merge into…" });
    await expect(merge.getByRole("radio", { name: new RegExp(extra) })).toHaveCount(0);
    await merge.getByRole("textbox", { name: "Find an idea" }).fill(keep.toUpperCase());
    await merge.getByRole("radio", { name: new RegExp(keep) }).click();
    await merge.getByRole("button", { name: "Merge ideas" }).click();
    await expect(staff.page).toHaveURL(new RegExp(`/ideas/${keepId}$`));
    await page.goto(`/ideas/${extraId}`);
    await expect(page).toHaveURL(new RegExp(`/ideas/${keepId}$`));
    await expect(page.getByRole("heading", { name: keep })).toBeVisible();
  } finally {
    await staff.context.close();
  }
});

test("idea_report_remove_and_undo", async ({ page, browser }) => {
  const a = await userOn(page);
  const title = `A rude idea ${random()}`;
  const id = await suggest(page, title, "With rude details.");
  // Not your own idea, and not the team's.
  await page.goto(`/ideas/${id}`);
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("button", { name: "Report" })).toHaveCount(0);

  const b = await otherUser(browser);
  await b.page.goto(`/ideas/${id}`);
  await waitForApp(b.page);
  await b.page.getByRole("button", { name: "Report" }).click();
  const sheet = b.page.getByRole("dialog", { name: "Report this idea" });
  await sheet.getByRole("radio", { name: "Harassment or hate" }).click();
  await sheet.getByRole("button", { name: "Send report" }).click();
  await expect(sheet.getByText("Thanks. We'll take a look.")).toBeVisible();

  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await staff.page.goto("/admin");
    await waitForApp(staff.page);
    await staff.page
      .getByRole("region", { name: "Open cases" })
      .getByRole("button")
      .filter({ hasText: title })
      .click();
    await expect(staff.page).toHaveURL(/\/admin\/idea/);
    await waitForApp(staff.page);
    const now = staff.page.getByRole("group", { name: "As it is now" });
    await expect(now.getByText(title)).toBeVisible();
    await expect(now.getByText("With rude details.")).toBeVisible();
    await staff.page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
    expect((await b.page.goto(`/ideas/${id}`))?.status()).toBe(404);

    await staff.page.goto("/admin");
    await waitForApp(staff.page);
    await staff.page.getByRole("tab", { name: "Recent actions" }).click();
    const row = staff.page
      .getByRole("listitem")
      .filter({ hasText: `@${a.username}` })
      .filter({ hasText: "Removed" });
    await row.getByRole("button", { name: /^Undo/ }).click();
    await expect(row.getByText("Undone")).toBeVisible();
    expect((await b.page.goto(`/ideas/${id}`))?.status()).toBe(200);
  } finally {
    await staff.context.close();
  }
});

test("missing_idea_is_not_found", async ({ page }) => {
  for (const path of ["/ideas/999999999", "/ideas/nope"])
    expect((await page.goto(path))?.status()).toBe(404);
});
