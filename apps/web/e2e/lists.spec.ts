import { expect, test, type Page } from "@playwright/test";
import {
  AMELIE,
  cleanUpAccounts,
  openLogDialog,
  openProfile,
  rate,
  requestCode,
  waitForApp,
} from "./helpers";
import { waitForCode } from "./mailpit";

const { userOn, otherUser } = cleanUpAccounts();

/** Makes a list from /lists/new and waits for its page. Returns the list page's address. */
async function makeList(
  page: Page,
  name: string,
  options: { ranked?: boolean; collaborative?: boolean } = {},
): Promise<string> {
  await page.goto("/lists/new");
  await waitForApp(page);
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  if (options.ranked) await page.getByRole("switch", { name: "Ranked" }).click();
  if (options.collaborative) {
    await page.getByRole("switch", { name: "Friends can add to this list" }).click();
  }
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/list\/\d+-[a-z0-9-]+$/);
  await waitForApp(page);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** Adds a title from the list page's search box. */
async function addTitle(page: Page, query: string, name: string) {
  const search = page.getByRole("searchbox", { name: "Search titles to add" });
  await search.fill(query);
  const added = page.waitForResponse((r) => r.url().includes("/rpc/add_to_list"));
  await page.getByRole("button", { name: `Add ${name}` }).click();
  expect((await added).ok()).toBe(true);
  await expect(entries(page).filter({ hasText: name })).toHaveCount(1);
}

/** Invites a friend from the list's page. */
async function inviteFriend(page: Page, username: string) {
  await page.getByRole("button", { name: "Invite a friend" }).click();
  const invite = page.getByRole("dialog", { name: "Invite a friend" });
  await expect(invite).toBeVisible();
  await invite.getByRole("searchbox", { name: "Search your friends" }).fill(username.slice(0, 6));
  await invite.getByRole("button", { name: `Invite @${username}` }).click();
  await expect(invite.getByText("Invited")).toBeVisible();
  await invite.getByRole("button", { name: "Close" }).click();
}

function entries(page: Page) {
  return page.getByRole("list", { name: "Titles in this list" }).getByRole("listitem");
}

async function entryNames(page: Page): Promise<string[]> {
  const names = ["The Long Intermission", "Harbor Lights", "Amélie Rêve"];
  const texts = await entries(page).allTextContents();
  return texts.map((t) => names.find((n) => t.includes(n)) ?? t);
}

test("watchlist-toggle-and-clear-on-log", async ({ page }) => {
  const a = await userOn(page);

  await openProfile(page, a.username, "watchlist");
  await expect(
    page.getByText("Nothing on your watchlist yet. Tap Watchlist on any movie or show."),
  ).toBeVisible();

  await page.goto(AMELIE);
  await waitForApp(page);
  await page.getByRole("button", { name: "Watchlist", exact: true }).click();
  await expect(page.getByRole("button", { name: "On your watchlist" })).toBeVisible();
  await page.reload();
  await waitForApp(page);
  await expect(page.getByRole("button", { name: "On your watchlist" })).toBeVisible();

  await openProfile(page, a.username, "watchlist");
  await expect(page.getByRole("link", { name: "Amélie Rêve" })).toBeVisible();

  // Logging a title takes it off the watchlist.
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Watchlist", exact: true })).toBeVisible();

  await openProfile(page, a.username, "watchlist");
  await expect(
    page.getByText("Nothing on your watchlist yet. Tap Watchlist on any movie or show."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Amélie Rêve" })).toHaveCount(0);
});

test("watchlist-clears-on-log-without-reload", async ({ page }) => {
  await userOn(page);
  await page.goto(AMELIE);
  await waitForApp(page);
  await page.getByRole("button", { name: "Watchlist", exact: true }).click();
  await expect(page.getByRole("button", { name: "On your watchlist" })).toBeVisible();

  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Watchlist", exact: true })).toBeVisible();
});

test("create-ranked-list", async ({ page }) => {
  const a = await userOn(page);
  const path = await makeList(page, "Train Movies", { ranked: true });
  expect(path).toMatch(/-train-movies$/);

  await addTitle(page, "intermission", "The Long Intermission");
  await addTitle(page, "harbor", "Harbor Lights");
  await addTitle(page, "amelie", "Amélie Rêve");
  expect(await entryNames(page)).toEqual(["The Long Intermission", "Harbor Lights", "Amélie Rêve"]);

  const saved = page.waitForResponse((r) => r.url().includes("/rpc/reorder_list"));
  await page.getByRole("button", { name: "Move Amélie Rêve up" }).click();
  expect((await saved).ok()).toBe(true);
  expect(await entryNames(page)).toEqual(["The Long Intermission", "Amélie Rêve", "Harbor Lights"]);

  await page.reload();
  await waitForApp(page);
  expect(await entryNames(page)).toEqual(["The Long Intermission", "Amélie Rêve", "Harbor Lights"]);
  // Ranked lists are numbered.
  await expect(entries(page).nth(1)).toContainText("2");

  // The bare id (as in notification links) moves to the full address.
  const id = /\/list\/(\d+)-/.exec(path)![1];
  await page.goto(`/list/${id}`);
  await expect(page).toHaveURL(new RegExp(`${path}$`));

  // It shows on the profile's Lists tab.
  await openProfile(page, a.username, "lists");
  await expect(page.getByRole("link", { name: /Train Movies/ })).toBeVisible();
});

test("collaborative-list", async ({ page, browser }) => {
  const a = await userOn(page);
  const b = await otherUser(browser);

  // A and B follow each other, so they are friends.
  await openProfile(b.page, a.username);
  await b.page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(b.page.getByRole("button", { name: "Following", exact: true })).toBeVisible();
  await openProfile(page, b.username);
  await page.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(page.getByRole("button", { name: "Following", exact: true })).toBeVisible();

  const path = await makeList(page, "Road Trip", { collaborative: true });
  await inviteFriend(page, b.username);

  // B finds the invitation on their own Lists tab, where nobody else sees it.
  const withFriends = (p: Page) => p.getByRole("region", { name: "Lists with friends" });
  await openProfile(b.page, b.username, "lists");
  await expect(b.page.getByText("No lists yet.")).toBeVisible();
  await expect(withFriends(b.page)).toContainText("Invited");
  await openProfile(page, b.username, "lists");
  await expect(page.getByText(`@${b.username} hasn't made any lists yet.`)).toBeVisible();
  await expect(withFriends(page)).toHaveCount(0);
  await openProfile(page, a.username, "lists");
  await expect(page.getByRole("link", { name: "Road Trip" })).toBeVisible();
  await expect(withFriends(page)).toHaveCount(0);

  await withFriends(b.page)
    .getByRole("link", { name: /^Road Trip, Invited/ })
    .click();
  await expect(b.page).toHaveURL(new RegExp(`${path}$`));
  await waitForApp(b.page);
  await expect(b.page.getByText(`@${a.username} invited you to add to this list.`)).toBeVisible();
  await expect(b.page.getByRole("searchbox", { name: "Search titles to add" })).toHaveCount(0);
  await b.page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(b.page.getByRole("button", { name: "Accept invitation" })).toHaveCount(0);
  await addTitle(b.page, "harbor", "Harbor Lights");

  // Accepted, it stays there for B, and still for nobody else.
  await makeList(page, "Second Trip", { collaborative: true });
  await inviteFriend(page, b.username);
  await openProfile(b.page, b.username, "lists");
  await expect(withFriends(b.page).getByRole("link")).toHaveCount(2);
  await expect(
    withFriends(b.page).getByRole("link", { name: `Second Trip, Invited · by @${a.username}` }),
  ).toBeVisible();
  await expect(
    withFriends(b.page).getByRole("link", { name: `Road Trip, by @${a.username}` }),
  ).toBeVisible();
  await openProfile(page, b.username, "lists");
  await expect(page.getByText(`@${b.username} hasn't made any lists yet.`)).toBeVisible();
  await expect(page.getByText("Road Trip")).toHaveCount(0);

  await page.goto(path);
  await waitForApp(page);
  const entry = entries(page).filter({ hasText: "Harbor Lights" });
  await expect(entry).toContainText(`added by @${b.username}`);
  await expect(page.getByRole("link", { name: `@${b.username}` }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: `Remove @${b.username}` })).toBeVisible();
});

test("list-like-and-comment", async ({ page, browser }) => {
  const a = await userOn(page);
  const path = await makeList(page, "Cozy Picks");
  await expect(page.getByText("0 likes")).toBeVisible();

  const b = await otherUser(browser);
  await b.page.goto(path);
  await waitForApp(b.page);
  const like = b.page.getByRole("button", { name: "Like this list" });
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(b.page.getByText("1 like", { exact: true })).toBeVisible();

  await b.page.getByRole("textbox", { name: "Write a comment" }).fill(`@${a.username} great`);
  await b.page.getByRole("button", { name: "Post", exact: true }).click();
  const posted = b.page.getByRole("article").filter({ hasText: `@${b.username}` });
  await expect(posted).toContainText(`@${a.username} great`);
  await expect(b.page.getByRole("textbox", { name: "Write a comment" })).toHaveValue("");

  await page.reload();
  await waitForApp(page);
  await expect(page.getByText("1 like", { exact: true })).toBeVisible();
  // The owner can't like their own list.
  await expect(page.getByRole("button", { name: "Like this list" })).toHaveCount(0);
  const comment = page.getByRole("article").filter({ hasText: `@${b.username}` });
  await expect(comment.getByRole("link", { name: `@${b.username}` })).toHaveAttribute(
    "href",
    `/u/${b.username}`,
  );
  await expect(comment).toContainText(`@${a.username} great`);
  await expect(comment.getByRole("link", { name: `@${a.username}` })).toHaveAttribute(
    "href",
    `/u/${a.username}`,
  );
});

// A new account gets 10 comments a day, so this one signs in as the seeded established account
// (supabase/seed.sql, "veteran") and deletes its list afterwards: the comments go with the list,
// so the daily count drops back for the next run.
test("show-earlier-comments", async ({ page }) => {
  const email = "e2e_veteran@example.test";
  const seen = await requestCode(page, email);
  await page.getByRole("textbox", { name: "6-digit code" }).fill(await waitForCode(email, seen));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  const path = await makeList(page, "Chatty");
  try {
    await showEarlierComments(page, path);
  } finally {
    await page.goto(path);
    await waitForApp(page);
    await page.getByRole("button", { name: "Delete list" }).click();
    await expect(page.getByText("Delete this list?")).toBeVisible();
    await page.getByRole("button", { name: "Delete list" }).last().click();
    await expect(page).not.toHaveURL(/\/list\//);
  }
});

async function showEarlierComments(page: Page, path: string) {
  const box = page.getByRole("textbox", { name: "Write a comment" });
  const sent = page.waitForRequest((r) => r.url().includes("/rpc/post_comment"));
  await box.fill("comment number 1.");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  const request = await sent;
  await expect(page.getByRole("article")).toHaveCount(1);
  // 51 more, sent the way the page sent that one.
  const { apikey, authorization } = await request.allHeaders();
  for (let n = 2; n <= 52; n++) {
    const response = await page.request.post(request.url(), {
      headers: { apikey: apikey!, authorization: authorization! },
      data: { ...request.postDataJSON(), p_body: `comment number ${n}.` },
    });
    expect(response.ok()).toBe(true);
  }

  await page.goto(path);
  await waitForApp(page);
  const articles = page.getByRole("article");
  await expect(articles).toHaveCount(50);
  await expect(articles.first()).toContainText("comment number 3.");

  // When it fails it says so, and can be pressed again.
  const earlier = page.getByRole("button", { name: "Show earlier comments" });
  await page.route("**/rest/v1/comments?*", (route) =>
    route.fulfill({ status: 400, json: { message: "nope" } }),
  );
  await earlier.click();
  await expect(page.getByText("We couldn't load earlier comments. Try again.")).toBeVisible();
  await page.unroute("**/rest/v1/comments?*");

  // A new comment pushes one off the newest page; none may go missing.
  await earlier.click();
  await expect(articles).toHaveCount(52);
  await expect(earlier).toHaveCount(0);
  await expect(articles.first()).toContainText("comment number 1.");
  await box.fill("comment number 53.");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(articles).toHaveCount(53);
  await expect(articles.last()).toContainText("comment number 53.");

  // An early comment that's deleted goes from the page at once.
  await articles
    .first()
    .getByRole("button", { name: /^Delete comment/ })
    .click();
  await expect(articles).toHaveCount(52);
  await expect(articles.first()).toContainText("comment number 2.");
}

test("edit-list-settings", async ({ page }) => {
  await userOn(page);
  const path = await makeList(page, "Solo Picks");
  await expect(page.getByRole("button", { name: "Invite a friend" })).toHaveCount(0);

  await page.getByRole("button", { name: "Edit list" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit list" });
  await expect(dialog.getByRole("textbox", { name: "Name" })).toHaveValue("Solo Picks");
  await dialog.getByRole("switch", { name: "Friends can add to this list" }).click();
  // The description stops at 1,000 characters and says so.
  const description = dialog.getByRole("textbox", { name: "Description (optional)" });
  await description.fill("d".repeat(1000));
  await description.press("End");
  await description.press("x");
  await expect(description).toHaveValue("d".repeat(1000));
  await expect(dialog.getByText("1000/1000")).toBeVisible();
  await expect(dialog.getByText("Descriptions can be up to 1,000 characters.")).toBeVisible();
  await description.fill("For the two of us");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole("button", { name: "Invite a friend" })).toBeVisible();
  await expect(page.getByText("For the two of us")).toBeVisible();

  // Someone who isn't a suggestion can be invited by username, but only a friend.
  await page.getByRole("button", { name: "Invite a friend" }).click();
  const invite = page.getByRole("dialog", { name: "Invite a friend" });
  await invite.getByRole("searchbox", { name: "Search your friends" }).fill("@alice");
  await invite.getByRole("button", { name: "Invite @alice" }).click();
  await expect(invite.getByText("You can only invite people who follow you back.")).toBeVisible();
  await invite.getByRole("searchbox", { name: "Search your friends" }).fill("no_such_person_x");
  await invite.getByRole("button", { name: "Invite @no_such_person_x" }).click();
  await expect(invite.getByText("There's no account with that username.")).toBeVisible();
  await invite.getByRole("button", { name: "Close" }).click();

  // Renaming moves the list to its new address.
  await page.getByRole("button", { name: "Edit list" }).click();
  await expect(
    dialog.getByRole("switch", { name: "Friends can add to this list" }),
  ).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Duo Picks");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${path.replace("solo-picks", "duo-picks")}$`));
  await expect(page.getByRole("heading", { name: "Duo Picks", level: 1 })).toBeVisible();
  await expect(dialog).toBeHidden();
});

test("list-editing-guards", async ({ page }) => {
  await userOn(page);
  await makeList(page, "Guarded");

  // A failed add shows one error, not two.
  await page.route("**/rpc/add_to_list", (route) =>
    route.fulfill({ status: 400, json: { code: "P0001", message: "list_full" } }),
  );
  await page.getByRole("searchbox", { name: "Search titles to add" }).fill("harbor");
  await page.getByRole("button", { name: "Add Harbor Lights" }).click();
  await expect(page.getByText("A list can hold up to 500 titles.")).toHaveCount(1);
  await expect(page.getByText(/couldn't add that title/)).toHaveCount(0);
  await page.unroute("**/rpc/add_to_list");

  await addTitle(page, "harbor", "Harbor Lights");
  await addTitle(page, "amelie", "Amélie Rêve");

  // Moving waits for the last move to save.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rpc/reorder_list", async (route) => {
    await held;
    await route.continue();
  });
  const down = page.getByRole("button", { name: "Move Amélie Rêve down" });
  await page.getByRole("button", { name: "Move Amélie Rêve up" }).click();
  await expect(down).toHaveAttribute("aria-disabled", "true");
  release();
  await expect(down).not.toHaveAttribute("aria-disabled", "true");

  // Notes stop at 280 characters and say so.
  await page.getByRole("button", { name: "Edit note for Harbor Lights" }).click();
  const note = page.getByRole("textbox", { name: "Note", exact: true });
  await note.fill("n".repeat(280));
  await note.press("End");
  await note.press("x");
  await expect(note).toHaveValue("n".repeat(280));
  await expect(page.getByText("280/280")).toBeVisible();
  await expect(page.getByText("Notes can be up to 280 characters.")).toBeVisible();
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("old-comment-no-hydration-error", async ({ page, browser }) => {
  await userOn(page);
  const path = await makeList(page, "Time Capsule");
  await page.getByRole("textbox", { name: "Write a comment" }).fill("from a while ago");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("article")).toContainText("from a while ago");

  // A visitor whose clock is 8 days on sees the comment as 8 days old, in their own time zone.
  const context = await browser.newContext({ timezoneId: "Pacific/Honolulu" });
  try {
    const visitor = await context.newPage();
    const problems: string[] = [];
    const note = (text: string) => {
      if (/hydrat|Minified React error/i.test(text)) problems.push(text);
    };
    visitor.on("console", (m) => note(m.text()));
    visitor.on("pageerror", (e) => note(String(e)));
    await visitor.clock.setFixedTime(Date.now() + 8 * 86_400_000);
    await visitor.goto(path);
    await waitForApp(visitor);
    await expect(visitor.getByRole("article")).toContainText(
      /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d+/,
    );
    expect(problems).toEqual([]);
  } finally {
    await context.close();
  }
});
