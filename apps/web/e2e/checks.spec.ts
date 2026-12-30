// The automatic checks, as authors, other people and staff see them. These turn the checks on for the
// whole local database, so they are a Playwright project of their own that runs after every other spec
// (see playwright.config.ts). To run only these: playwright test --project=checks --no-deps
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  AMELIE_TMDB,
  apiAs,
  createList,
  HARBOR_TMDB,
  logTitle,
  must,
  SEED_STAFF,
  SEED_VETERAN,
  seedDb,
  seedWindow,
  titleId,
} from "./api";
import {
  answerCheck,
  blurReview,
  floodRatings,
  noteOnReview,
  removeFlood,
  setChecks,
  staffLookAt,
} from "./checks-db";
import {
  AMELIE,
  cleanUpAccounts,
  HARBOR,
  openLogDialog,
  openProfile,
  random,
  rate,
  waitForApp,
} from "./helpers";

const accounts = cleanUpAccounts();
const NOTE = "Only you can see this while we check it.";
const REMOVED = /This was removed, so only you can see it/;

// Each test has accounts of its own. No retry sharing: a failed test must not leave the switch on.
test.beforeAll(() => setChecks(true));
test.afterAll(() => setChecks(false));

async function open(page: Page, path: string) {
  await page.goto(path);
  // Not sent to sign-in or setup instead: "they don't see it" must be about the page itself.
  expect(new URL(page.url()).pathname.startsWith(path)).toBe(true);
  await waitForApp(page);
}

/** Runs `look` in a window signed in as a seeded person who has nothing to do with the author. */
async function asSomeoneElse(browser: Browser, look: (page: Page) => Promise<void>) {
  const { context, page } = await seedWindow(browser, SEED_VETERAN);
  try {
    await look(page);
  } finally {
    await context.close();
  }
}

/** Logs Amélie Rêve with a review, through the site, as the person on this page. */
async function reviewAmelie(page: Page, words: string) {
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("textbox", { name: "Review" }).fill(words);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

async function editLastLog(page: Page) {
  await open(page, AMELIE);
  const dialog = await openLogDialog(page, /^You rated it/);
  await dialog.getByRole("button", { name: "Edit last log" }).click();
  return dialog;
}

async function myReviewId(page: Page): Promise<number> {
  const db = await apiAs(page.context());
  const { data: auth } = await db.auth.getUser();
  const row = must(
    await db
      .from("logs")
      .select("id")
      .eq("user_id", auth.user?.id ?? "")
      .single(),
  ) as { id: number };
  return row.id;
}

test("author_sees_others_dont", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Waiting words ${random()}`;
  await reviewAmelie(page, words);

  // To its author it is a review like any other: title page, profile, diary, its own page.
  await expect(page.getByText(words)).toBeVisible();
  await expect(page.getByText(NOTE)).toHaveCount(0);
  await open(page, AMELIE);
  await expect(page.getByText(words)).toBeVisible();
  await openProfile(page, username);
  await expect(page.getByText(words)).toBeVisible();
  await expect(page.getByRole("link", { name: /^Comments on/ })).toHaveCount(0);
  const review = `/review/${await myReviewId(page)}`;
  await open(page, review);
  await expect(page.getByText(words)).toBeVisible();
  // Nobody could answer a comment on it yet, and the words stay out of link previews.
  await expect(page.getByRole("textbox", { name: /comment/i })).toHaveCount(0);
  expect(await page.locator("head").innerHTML()).not.toContain(words);

  await asSomeoneElse(browser, async (other) => {
    await open(other, AMELIE);
    await expect(other.getByText(words)).toHaveCount(0);
    await openProfile(other, username);
    await expect(other.getByText(`@${username}`).first()).toBeVisible();
    await expect(other.getByText(words)).toHaveCount(0);
    expect((await other.goto(review))?.status()).toBe(404);
  });
});

test("approved_appears", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Approved words ${random()}`;
  await reviewAmelie(page, words);
  answerCheck(username, "review", "approve");
  const review = `/review/${await myReviewId(page)}`;

  await open(page, AMELIE);
  await expect(page.getByText(words)).toHaveCount(1);
  await open(page, review);
  await expect(page.getByRole("textbox", { name: /comment/i })).toBeVisible();
  await asSomeoneElse(browser, async (other) => {
    await open(other, review);
    await expect(other.getByText(words)).toBeVisible();
  });
});

test("edit_rating_keeps_held_review", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Kept words ${random()}`;
  await reviewAmelie(page, words);

  const dialog = await editLastLog(page);
  await expect(dialog.getByRole("textbox", { name: "Review" })).toHaveValue(words);
  await rate(page, 2);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /^You rated it 2/ })).toBeVisible();
  await expect(page.getByText(words)).toBeVisible();

  // Still the same waiting words, which then go public.
  answerCheck(username, "review", "approve");
  await asSomeoneElse(browser, async (other) => {
    await openProfile(other, username);
    await expect(other.getByText(words)).toBeVisible();
  });
});

test("unsure_note_then_staff_approves", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Unsure words ${random()}`;
  await reviewAmelie(page, words);
  answerCheck(username, "review", "staff", "harassment");
  await open(page, AMELIE);
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText(/988/)).toHaveCount(0);

  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await open(staff.page, "/admin");
    await expect(staff.page.getByText(/^Claude is (on|off): /)).toBeVisible();
    await staff.page
      .getByRole("button", { name: new RegExp(`Automatic check, @${username}: .*${words}`) })
      .click();
    await expect(
      staff.page.getByRole("heading", { name: `Automatic check: review by @${username}` }),
    ).toBeVisible();

    // The check wasn't sure, so no strike is suggested.
    await expect(staff.page.getByText("Suggested")).toHaveCount(0);

    // The author changes the words while staff read them: the answer must not count for the new ones.
    const newWords = `Changed words ${random()}`;
    const db = await apiAs(page.context());
    must(
      await db
        .from("logs")
        .update({ review: newWords })
        .eq("id", await myReviewId(page)),
    );
    answerCheck(username, "review", "staff", "harassment");
    await staff.page.getByRole("button", { name: "Approve" }).click();
    await expect(staff.page.getByText(/nothing was done/)).toBeVisible();
    await expect(staff.page.getByText(newWords)).toBeVisible();

    await staff.page.getByRole("button", { name: "Approve" }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
    await expect(staff.page.getByText(newWords)).toHaveCount(0);

    await open(page, AMELIE);
    await expect(page.getByText(newWords)).toBeVisible();
    await expect(page.getByText(NOTE)).toHaveCount(0);
    await asSomeoneElse(browser, async (other) => {
      await openProfile(other, username);
      await expect(other.getByText(newWords)).toBeVisible();
    });
  } finally {
    await staff.context.close();
  }
});

test("risk_shows_988_to_author", async ({ page }) => {
  const { username } = await accounts.userOn(page);
  await reviewAmelie(page, `Worrying words ${random()}`);
  answerCheck(username, "review", "staff", "risk");
  await open(page, `/review/${await myReviewId(page)}`);
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText(/call or text 988/)).toBeVisible();
});

test("risk_removed_kindly", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Worrying words ${random()}`;
  await reviewAmelie(page, words);
  answerCheck(username, "review", "staff", "risk");

  // Staff can approve or remove it, and nothing else: this person broke no rule.
  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await open(staff.page, "/admin");
    await staff.page
      .getByRole("button", { name: new RegExp(`Automatic check, @${username}: .*${words}`) })
      .click();
    await expect(staff.page.getByText("Why it's here: Someone may be at risk")).toBeVisible();
    await expect(staff.page.getByRole("button", { name: "Approve" })).toBeVisible();
    await expect(staff.page.getByRole("button", { name: /warn|limit|suspend|ban/i })).toHaveCount(
      0,
    );
    await staff.page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
    await staff.page.getByRole("tab", { name: "Recent actions" }).click();
    const action = staff.page.getByRole("listitem").filter({ hasText: words });
    await expect(action).toContainText(`Removed @${username}`);
    await expect(action).toContainText("Someone may be at risk");
  } finally {
    await staff.context.close();
  }

  await open(page, "/home");
  await expect(page.getByRole("status").filter({ hasText: "We removed" })).toHaveText(
    "We removed your review of Amélie Rêve, and we hope you're okay. If you have any questions, email support@screenbuff.app. If someone is in danger right now, call or text 988 (Suicide & Crisis Lifeline) or call 911.",
  );
  const dialog = await editLastLog(page);
  await expect(dialog.getByRole("textbox", { name: "Review" })).toHaveValue(words);
  await expect(dialog.getByText(REMOVED)).toBeVisible();
  await expect(dialog.getByText(/call or text 988/)).toBeVisible();
});

test("public_text_under_review", async ({ page, browser }) => {
  // Written before the checks were on, so it is public, and stays so while staff look at it.
  setChecks(false);
  const { username } = await accounts.userOn(page);
  const words = `Older words ${random()}`;
  await reviewAmelie(page, words);
  const db = await apiAs(page.context());
  const title = `Older idea ${random()}`;
  const idea = must(await db.rpc("suggest_idea", { p_title: title, p_body: "" })) as number;
  setChecks(true);
  const id = await myReviewId(page);
  staffLookAt("review", id, "risk");
  staffLookAt("idea", idea, "harassment");

  // The author gets the 988 line, but isn't told that only they can see it.
  for (const path of [AMELIE, `/review/${id}`, `/u/${username}`]) {
    await open(page, path);
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText(/call or text 988/)).toBeVisible();
    await expect(page.getByText(NOTE)).toHaveCount(0);
  }
  await open(page, `/review/${id}`);
  await expect(page.getByRole("textbox", { name: /comment/i })).toBeVisible();
  await open(page, `/ideas/${idea}`);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText(NOTE)).toHaveCount(0);
  // Nobody else gets the line.
  await asSomeoneElse(browser, async (other) => {
    await open(other, `/review/${id}`);
    await expect(other.getByText(words)).toBeVisible();
    await expect(other.getByText(/988/)).toHaveCount(0);
  });

  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await open(staff.page, "/admin");
    await staff.page
      .getByRole("button", { name: new RegExp(`Automatic check, @${username}: .*${words}`) })
      .click();
    await expect(staff.page.getByText("This isn't hidden while you decide.")).toBeVisible();
  } finally {
    await staff.context.close();
    // An idea outlives its author's account, so take it off the board here.
    must(await (await seedDb(SEED_STAFF)).rpc("staff_remove_idea", { p_id: idea }));
  }
});

test("rejected_shows_notice", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Removed words ${random()}`;
  await reviewAmelie(page, words);
  answerCheck(username, "review", "reject", "spam");

  await open(page, "/home");
  await expect(page.getByRole("status").filter({ hasText: /removed/i })).toBeVisible();
  await open(page, AMELIE);
  await expect(page.getByText(words)).toHaveCount(0);
  await openProfile(page, username);
  await expect(page.getByText(words)).toHaveCount(0);

  // The form still has the words, and a new rating doesn't erase them.
  let dialog = await editLastLog(page);
  await expect(dialog.getByRole("textbox", { name: "Review" })).toHaveValue(words);
  await expect(dialog.getByText(REMOVED)).toBeVisible();
  await rate(page, 3);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(words)).toHaveCount(0);
  dialog = await editLastLog(page);
  await expect(dialog.getByRole("textbox", { name: "Review" })).toHaveValue(words);

  // Staff see what the check did, and can add a strike to it, once.
  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await open(staff.page, "/admin");
    await staff.page.getByRole("tab", { name: "Recent actions" }).click();
    const action = staff.page.getByRole("listitem").filter({ hasText: words });
    await expect(action.getByText(/Automatic check/)).toBeVisible();
    const strike = action.getByRole("link", { name: "Open to add a strike" });
    await strike.click();
    await expect(staff.page.getByRole("button", { name: "Approve" })).toHaveCount(0);
    // The same case open in a second tab, to try a second strike from.
    const late = await staff.context.newPage();
    await open(late, new URL(staff.page.url()).pathname);
    await staff.page.getByRole("button", { name: /^Warn/ }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
    await staff.page.getByRole("tab", { name: "Recent actions" }).click();
    await expect(action.first()).toBeVisible();
    await expect(strike).toHaveCount(0);

    const warn = late.getByRole("button", { name: /^(Warn|Limit)/ }).first();
    // The database refuses the strike, and then the case can't be read again to say why.
    await late.route("**/rest/v1/rpc/mod_case", (route) => route.abort());
    await warn.click();
    await expect(late.getByText("That didn't work. Refresh and try again.")).toBeVisible();
    await late.unroute("**/rest/v1/rpc/mod_case");
    await warn.click();
    await expect(late.getByText("This already has a strike, so nothing was added.")).toBeVisible();
    await expect(warn).toHaveCount(0);
  } finally {
    await staff.context.close();
  }
});

test("held_comment_no_notification", async ({ page, browser }) => {
  const author = await accounts.userOn(page);
  const db = await apiAs(page.context());
  const logId = await logTitle(db, {
    titleId: await titleId(db, "movie", AMELIE_TMDB),
    kind: "movie",
    review: "Something to talk about",
  });
  answerCheck(author.username, "review", "approve");

  const friend = await accounts.otherUser(browser);
  const words = `Held comment ${random()}`;
  await open(friend.page, `/review/${logId}`);
  await friend.page.getByRole("textbox", { name: /comment/i }).fill(words);
  await friend.page.getByRole("button", { name: "Post" }).click();
  await expect(friend.page.getByRole("article").filter({ hasText: words })).toBeVisible();

  await open(page, "/notifications");
  await expect(page.getByText(`@${friend.username}`)).toHaveCount(0);
  await open(page, `/review/${logId}`);
  await expect(page.getByText(words)).toHaveCount(0);

  answerCheck(friend.username, "comment", "approve");
  await open(page, "/notifications");
  await expect(page.getByText(new RegExp(friend.username)).first()).toBeVisible();
  await open(page, `/review/${logId}`);
  await expect(page.getByText(words)).toBeVisible();
});

test("forms_keep_held_words", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const id = random();
  const db = await apiAs(page.context());
  const [amelie, harbor] = [
    await titleId(db, "movie", AMELIE_TMDB),
    await titleId(db, "tv", HARBOR_TMDB),
  ];

  // Profile: changing the bio leaves the waiting name alone.
  await open(page, "/settings/profile");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(`Name ${id}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  answerCheck(username, "display_name", "staff", "harassment");
  await open(page, "/settings/profile");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveValue(`Name ${id}`);
  await expect(page.getByText(NOTE)).toBeVisible();
  await page.getByRole("textbox", { name: "Bio" }).fill(`Bio ${id}`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await openProfile(page, username);
  await expect(page.getByText(`Name ${id}`).first()).toBeVisible();
  await expect(page.getByText(`Bio ${id}`)).toBeVisible();
  await asSomeoneElse(browser, async (other) => {
    await openProfile(other, username);
    await expect(other.getByText(`@${username}`).first()).toBeVisible();
    await expect(other.getByText(`Name ${id}`)).toHaveCount(0);
    await expect(other.getByText(`Bio ${id}`)).toHaveCount(0);
  });

  // A list and a note on it: both are the owner's alone, and the note opens with its words.
  const listId = await createList(db, `List ${id}`, [amelie]);
  must(
    await db.rpc("set_list_note", {
      p_list_id: listId,
      p_title_id: amelie,
      p_note: `Note ${id}`,
    }),
  );
  answerCheck(username, "list", "staff", "spam");
  answerCheck(username, "list_note", "reject", "spam");
  await open(page, `/list/${listId}`);
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText(`Note ${id}`)).toHaveCount(0);
  await page.getByRole("button", { name: /^Edit note for/ }).click();
  const note = page.getByRole("dialog").getByRole("textbox", { name: "Note" });
  await expect(note).toHaveValue(`Note ${id}`);
  await expect(page.getByText(REMOVED)).toBeVisible();
  await note.fill(`Better note ${id}`);
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(`Better note ${id}`)).toBeVisible();
  await openProfile(page, username, "lists");
  await expect(page.getByRole("link", { name: `List ${id}` })).toContainText(NOTE);

  // Top 5: the note shows, and saving the Top 5 again keeps it.
  const logId = await logTitle(db, { titleId: harbor, kind: "show", review: null });
  const [episode] = must(
    await db.from("episodes").select("id").eq("title_id", harbor).order("id").limit(1),
  ) as { id: number }[];
  must(
    await db.rpc("save_top5", {
      p_title_id: harbor,
      p_picks: [{ episode_id: episode?.id, note: `Pick ${id}` }],
    }),
  );
  await open(page, HARBOR);
  await expect(page.getByText(`Pick ${id}`)).toBeVisible();
  await page.getByRole("button", { name: "Edit your Top 5" }).click();
  await page.getByRole("button", { name: "Save Top 5" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(`Pick ${id}`)).toBeVisible();
  const held = must(
    await db.from("content_checks").select("held_body").eq("log_id", logId).eq("kind", "top5_note"),
  );
  expect(held).toEqual([{ held_body: `Pick ${id}` }]);
});

test("auto_blur_shows_author_button", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `He was the courier ${random()}`;
  const WHY = "We blurred this because it may give something away.";
  await reviewAmelie(page, words);
  blurReview(username);
  const review = `/review/${await myReviewId(page)}`;
  const button = page.getByRole("button", { name: "Not a spoiler" });

  // Its author sees why, in all three places. Their own "Contains spoilers" stays as it was.
  for (const path of [AMELIE, `/u/${username}`, review]) {
    await open(page, path);
    await expect(page.getByText(WHY)).toBeVisible();
    await expect(page.getByText(words)).toHaveCount(0);
    await expect(button).toBeVisible();
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.content()).not.toContain(words);

  // Everyone else sees the cover, and nothing that explains it.
  await asSomeoneElse(browser, async (other) => {
    for (const path of [AMELIE, `/u/${username}`, review]) {
      await open(other, path);
      await expect(other.getByRole("button", { name: /^Contains spoilers/ }).first()).toBeVisible();
      await expect(other.getByText(words)).toHaveCount(0);
      await expect(other.getByText(WHY)).toHaveCount(0);
      await expect(other.getByRole("button", { name: "Not a spoiler" })).toHaveCount(0);
    }
  });

  await button.click();
  await expect(page.getByText(words)).toBeVisible();
  await expect(button).toHaveCount(0);
  for (const path of [AMELIE, `/u/${username}`]) {
    await open(page, path);
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText(WHY)).toHaveCount(0);
  }
  await asSomeoneElse(browser, async (other) => {
    await open(other, review);
    await expect(other.getByText(words)).toBeVisible();
  });
});

test("staff see Claude's note on a reported review", async ({ page, browser }) => {
  const { username } = await accounts.userOn(page);
  const words = `Reported words ${random()}`;
  await reviewAmelie(page, words);
  answerCheck(username, "review", "approve");
  const id = await myReviewId(page);
  const reporter = await seedDb(SEED_VETERAN);
  must(
    await reporter.rpc("report_content", {
      p_kind: "review",
      p_id: String(id),
      p_reason: "spam",
      p_note: null,
    }),
  );
  noteOnReview(id, "Looks like an ad.");

  const staff = await seedWindow(browser, SEED_STAFF);
  try {
    await open(staff.page, "/admin");
    await staff.page
      .getByRole("button", { name: new RegExp(`${words}. Claude thinks: Looks like an ad.`) })
      .click();
    const note = staff.page.getByRole("group", { name: "Automatic check" });
    await expect(note.getByText("Claude thinks: Looks like an ad.")).toBeVisible();
    // It is only a note: the review is still there, and staff decide.
    await expect(staff.page.getByRole("button", { name: "Dismiss" })).toBeVisible();
    await staff.page.getByRole("button", { name: "Dismiss" }).click();
    await expect(staff.page).toHaveURL(/\/admin$/);
  } finally {
    await staff.context.close();
  }
  await open(page, AMELIE);
  await expect(page.getByText(words)).toBeVisible();
});

test("staff decide about unusual ratings", async ({ browser }) => {
  const name = `Flooded film ${random()}`;
  const about = `${name} (1995)`;
  const staff = await seedWindow(browser, SEED_STAFF);
  const { page } = staff;
  try {
    const title = floodRatings(name);
    const someone = await seedDb(SEED_VETERAN);
    const score = async () => {
      const [row] = must(await someone.rpc("title_rating_summary", { p_title_id: title })) as {
        total: number;
        average: number;
      }[];
      return `${row!.total} at ${row!.average}`;
    };
    const openCase = async () => {
      await open(page, "/admin");
      await page
        .getByRole("button", { name: new RegExp(`^Unusual ratings, Automatic check: ${name}`) })
        .click();
      await expect(page.getByRole("heading", { name: `Unusual ratings: ${about}` })).toBeVisible();
    };
    const undo = async (label: string) => {
      await page.getByRole("tab", { name: "Recent actions" }).click();
      const button = page.getByRole("button", { name: `Undo ${label} for ${about}` });
      await button.click();
      await expect(button).toHaveCount(0);
      await expect(page.getByText(`Undid an action: ${about}`).first()).toBeVisible();
    };
    // Only the older account's rating counts while the case is open.
    expect(await score()).toBe("1 at 4");

    await openCase();
    await expect(page.getByText("31 people rated it in that time.")).toBeVisible();
    await expect(page.getByText("30 of them (97%) gave 2 stars or less.")).toBeVisible();
    await expect(page.getByText("30 of them (97%) have new accounts.")).toBeVisible();
    await expect(page.getByText(/^From .+ to .+\.$/)).toBeVisible();
    await page.getByRole("button", { name: "Count them" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    expect(await score()).toBe("31 at 0.61");
    await undo("counted the ratings");
    expect(await score()).toBe("1 at 4");

    await openCase();
    // Someone else decides in the meantime.
    const colleague = await seedDb(SEED_STAFF);
    const queue = must(await colleague.rpc("mod_queue")) as { case_key: string; preview: string }[];
    const key = queue.find((c) => c.preview.startsWith(name))!.case_key;
    must(
      await colleague.rpc("mod_ratings_decide", { p_id: Number(key.split(":")[1]), p_count: true }),
    );
    await page.getByRole("button", { name: "Keep them out" }).click();
    await expect(page.getByText("This was already decided, so nothing was changed.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep them out" })).toHaveCount(0);
    expect(await score()).toBe("31 at 0.61");
    await open(page, "/admin");
    await undo("counted the ratings");

    await openCase();
    await page.getByRole("button", { name: "Keep them out" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    expect(await score()).toBe("1 at 4");
  } finally {
    removeFlood();
    await staff.context.close();
  }
});
