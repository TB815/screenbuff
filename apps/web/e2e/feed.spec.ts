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
  await expect(item.getByRole("link", { name: `@${a.username}` })).toHaveAttribute(
    "href",
    `/u/${a.username}`,
  );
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
  // When it can't be fetched the cover comes back, to press again.
  await b.page.route("**/rest/v1/logs?*", (route) =>
    route.fulfill({ status: 400, json: { message: "nope" } }),
  );
  await b.page.getByRole("button", cover).click();
  await expect(b.page.getByText("We couldn't load this review. Try again.")).toBeVisible();
  await expect(b.page.getByRole("button", cover)).toBeVisible();
  await b.page.unroute("**/rest/v1/logs?*");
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
  await expect(row).toHaveAttribute("aria-label", /mentioned you, (now|\d+m)$/);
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

test("late-notification-stays-unread", async ({ page, browser }) => {
  const a = await userOn(page);
  const b = await otherUser(browser);
  await page.goto("/lists/new");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Name" }).fill("Night Owls");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/list\/\d+-/);
  const listPath = new URL(page.url()).pathname;
  await follow(b.page, a.username);

  // A opens notifications, and B likes the list before A's browser gets to mark them read.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rpc/mark_notifications_read", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/notifications");
  await waitForApp(page);
  await expect(page.getByRole("link", { name: `@${b.username} followed you` })).toBeVisible();
  await b.page.goto(listPath);
  await waitForApp(b.page);
  const liked = b.page.waitForResponse(
    (r) => r.url().includes("list_like") && r.request().method() === "POST",
  );
  await b.page.getByRole("button", { name: "Like this list" }).click();
  expect((await liked).ok()).toBe(true);
  const refreshed = page.waitForResponse((r) => r.url().includes("_rsc="));
  release();
  await refreshed;

  // The follow was seen; the like still counts, and joins the list.
  const late = page.getByRole("link", { name: `@${b.username} liked your list Night Owls` });
  await expect(late).toBeVisible();
  await expect(page.getByRole("link", { name: "Notifications, 1 unread" })).toBeVisible();

  // Nothing's lost: the next visit marks it read.
  await page.reload();
  await waitForApp(page);
  await expect(late).toBeVisible();
  await expect(page.getByRole("link", { name: "Notifications, 0 unread" })).toBeVisible();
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

test("search-titles-dont-wait-for-people", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rpc/search_people_lists", async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  await page.goto("/search");
  await waitForApp(page);
  const search = page.getByRole("searchbox");
  await search.fill("harbor");
  await expect(page.getByRole("link", { name: /^Harbor Lights/ })).toBeVisible();

  // With no titles, it isn't "nothing" until the people and lists have answered too.
  const searched = page.waitForResponse((r) => r.url().includes("/functions/v1/catalog"));
  await search.fill("zzqxvkw");
  await searched;
  await expect(page.getByRole("link", { name: /^Harbor Lights/ })).toHaveCount(0);
  await expect(page.getByRole("status", { name: "Searching" })).toBeVisible();
  await expect(page.getByText("Nothing yet. Try a different spelling?")).toHaveCount(0);
  release();
  await expect(page.getByText("Nothing yet. Try a different spelling?")).toBeVisible();
});
