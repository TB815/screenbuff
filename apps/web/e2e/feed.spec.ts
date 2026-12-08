import { expect, test, type Page } from "@playwright/test";
import {
  AMELIE,
  cleanUpAccounts,
  openLogDialog,
  openProfile,
  random,
  rate,
  waitForApp,
} from "./helpers";

const { userOn, otherUser } = cleanUpAccounts();

/** Reviews Amélie Rêve and returns the review's own page, found from the title page's card. */
async function reviewAmelie(
  page: Page,
  username: string,
  text: string,
  spoilers = false,
): Promise<string> {
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("textbox", { name: "Review" }).fill(text);
  if (spoilers) await dialog.getByRole("switch", { name: "Contains spoilers" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const link = page.getByRole("link", { name: `Comments on @${username}'s review` });
  await expect(link).toHaveAttribute("href", /^\/review\/\d+$/);
  return (await link.getAttribute("href"))!;
}

async function follow(page: Page, username: string) {
  await openProfile(page, username);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following", exact: true })).toBeVisible();
}

async function openHome(page: Page) {
  await page.goto("/home");
  await waitForApp(page);
}

const feed = (page: Page) => page.getByRole("region", { name: "From people you follow" });

test("feed-shows-followed-activity", async ({ page, browser }) => {
  const a = await userOn(page);
  const b = await otherUser(browser);

  await openHome(b.page);
  await expect(feed(b.page).getByText("Follow people to see what they're watching.")).toBeVisible();
  await expect(feed(b.page).getByRole("link", { name: "Find people" })).toHaveAttribute(
    "href",
    "/search",
  );

  await follow(b.page, a.username);
  const text = `Dreamy ${random()}`;
  const path = await reviewAmelie(page, a.username, text);

  await openHome(b.page);
  const item = feed(b.page).getByRole("article").first();
  await expect(item).toContainText(`@${a.username} reviewed Amélie Rêve`);
  await expect(item).toContainText(text);
  await item.getByRole("link", { name: "Amélie Rêve" }).click();
  await expect(b.page).toHaveURL(new RegExp(`${path}$`));
  await expect(b.page.getByText(text)).toBeVisible();
});

test("feed-keeps-spoilers-covered", async ({ page, browser }) => {
  const a = await userOn(page);
  const b = await otherUser(browser);
  await follow(b.page, a.username);
  const secret = `secret_${random()}`;
  const path = await reviewAmelie(page, a.username, secret, true);

  // Nowhere in what the server sends: not the page, its title or description, nor Home.
  for (const url of [path, "/home"]) {
    const response = await b.page.request.get(url);
    expect(response.ok()).toBe(true);
    expect(await response.text()).not.toContain(secret);
  }

  const cover = { name: "Contains spoilers. Tap to show." };
  await openHome(b.page);
  await feed(b.page).getByRole("button", cover).click();
  await expect(feed(b.page).getByText(secret)).toBeVisible();

  await b.page.goto(path);
  await waitForApp(b.page);
  await expect(b.page.getByText(secret)).toHaveCount(0);
  await b.page.getByRole("button", cover).click();
  await expect(b.page.getByText(secret)).toBeVisible();
});

test("review-comments-and-mention", async ({ page, browser }) => {
  test.slow(); // three sign-ups
  const a = await userOn(page);
  const b = await otherUser(browser);
  const c = await otherUser(browser);
  const path = await reviewAmelie(page, a.username, `Lovely ${random()}`);

  await b.page.goto(path);
  await waitForApp(b.page);
  const like = b.page.getByRole("button", { name: "Like", exact: true });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await b.page.getByRole("textbox", { name: "Write a comment" }).fill(`agree? @${c.username}`);
  await b.page.getByRole("button", { name: "Post", exact: true }).click();
  const comments = b.page.getByRole("region", { name: "Comments" });
  await expect(comments.getByRole("article")).toContainText(`agree? @${c.username}`);

  await openHome(c.page);
  await c.page.getByRole("link", { name: "Notifications, 1 unread" }).click();
  await expect(c.page).toHaveURL(/\/notifications$/);
  const row = c.page.getByRole("link", { name: `@${b.username} mentioned you` });
  await expect(row).toBeVisible();
  // Opening the page marks everything read, so the badge clears, and stays clear.
  await expect(c.page.getByRole("link", { name: "Notifications, 0 unread" })).toBeVisible();
  await c.page.reload();
  await waitForApp(c.page);
  await expect(c.page.getByRole("link", { name: "Notifications, 0 unread" })).toBeVisible();
  await row.click();
  await expect(c.page).toHaveURL(new RegExp(`${path}$`));

  // A, whose review it is, hears about the comment and the like.
  await page.goto("/notifications");
  await waitForApp(page);
  await expect(
    page.getByRole("link", { name: `@${b.username} commented on your review of Amélie Rêve` }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: `@${b.username} liked your review of Amélie Rêve` }),
  ).toBeVisible();
});

test("review-page-hidden-or-missing", async ({ page, browser }) => {
  const a = await userOn(page);
  const path = await reviewAmelie(page, a.username, `Mine ${random()}`);
  const visitor = await browser.newContext();
  try {
    expect((await visitor.request.get(path)).status()).toBe(200);
    expect((await visitor.request.get("/review/999999999")).status()).toBe(404);
    expect((await visitor.request.get("/review/abc")).status()).toBe(404);

    await page.goto("/settings/account");
    await waitForApp(page);
    const saved = page.waitForResponse(
      (r) => r.url().includes("/rest/v1/profiles") && r.request().method() === "PATCH",
    );
    await page.getByRole("switch", { name: "Private account" }).click();
    expect((await saved).ok()).toBe(true);
    expect((await visitor.request.get(path)).status()).toBe(404);

    // Taking the review's text away leaves a log, which has no review page.
    await page.goto(AMELIE);
    await waitForApp(page);
    await page.getByRole("button", { name: "You rated it 4" }).click();
    const dialog = page.getByRole("dialog", { name: "What did you think?" });
    await dialog.getByRole("button", { name: "Edit last log" }).click();
    await dialog.getByRole("textbox", { name: "Review" }).fill("");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toBeHidden();
    expect((await page.request.get(path)).status()).toBe(404);
  } finally {
    await visitor.close();
  }
});

test("search-people-and-lists", async ({ page }) => {
  await userOn(page);
  const name = `Zephyr ${random()}`;
  await page.goto("/lists/new");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/list\/\d+-/);
  const listUrl = new URL(page.url()).pathname;

  await page.goto("/search");
  await waitForApp(page);
  const search = page.getByRole("searchbox");
  await search.fill("alce");
  const people = page.getByRole("region", { name: "People", exact: true });
  await expect(people.getByRole("link", { name: "Alice, @alice", exact: true })).toHaveAttribute(
    "href",
    "/u/alice",
  );

  await search.fill(name);
  const lists = page.getByRole("region", { name: "Lists", exact: true });
  await expect(lists.getByRole("link", { name: new RegExp(name) })).toHaveAttribute(
    "href",
    listUrl,
  );

  // Titles failing to load doesn't hide the people.
  await page.route("**/functions/v1/catalog", (route) => route.abort());
  await search.fill("alic");
  await expect(people.getByRole("link", { name: "Alice, @alice", exact: true })).toBeVisible();
});
