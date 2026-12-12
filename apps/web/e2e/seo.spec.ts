// Search engines and link previews: robots.txt, the tags on public pages, private accounts staying
// out, the sitemap, and the best-episodes page. The test server runs with indexing off (the
// default), so every page also carries `noindex` here; the indexing-on rules are unit tests
// (lib/seo.test.ts, lib/robots.test.ts).
import { expect, test, type Page } from "@playwright/test";
import {
  AMELIE_TMDB,
  apiAs,
  createList,
  HARBOR_TMDB,
  logTitle,
  must,
  saveTop5,
  setPrivate,
  titleId,
} from "./api";
import { cleanUpAccounts, waitForApp } from "./helpers";

const { userOn, otherUser } = cleanUpAccounts();

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://screenbuff.vercel.app").replace(
  /\/+$/,
  "",
);

async function meta(page: Page, selector: string, attribute = "content") {
  const found = page.locator(selector);
  if ((await found.count()) === 0) return null;
  return found.first().getAttribute(attribute);
}

/** The Open Graph image of the page just opened, or null. */
function ogImage(page: Page) {
  return meta(page, 'meta[property="og:image"]');
}

async function expectPreview(page: Page, path: string) {
  await page.goto(path);
  expect(await meta(page, 'meta[property="og:title"]'), path).toBeTruthy();
  expect(await meta(page, 'link[rel="canonical"]', "href"), path).toMatch(
    new RegExp(`^${SITE_URL}/`),
  );
}

/** Every address in every sitemap file (they are served signed out, from the same server). */
async function sitemapUrls(page: Page): Promise<string[]> {
  const urls: string[] = [];
  // Ids are kind * 1000 + page (lib/sitemap.ts); there are six kinds and every kind has a file 0.
  for (let kind = 0; kind < 6; kind++) {
    const response = await page.request.get(`/sitemap/${kind * 1000}.xml`);
    expect(response.status(), `sitemap ${kind * 1000}`).toBe(200);
    urls.push(...[...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!));
  }
  return urls;
}

test("sitemap_files_are_cached_briefly", async ({ request }) => {
  // Short on purpose: a database blip makes an empty file, which must not stick for long.
  const response = await request.get("/sitemap/0.xml");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("s-maxage=600");
});

test("sitemap_index_lists_files", async ({ request }) => {
  const response = await request.get("/sitemap-index.xml");
  expect(response.status()).toBe(200);
  const text = await response.text();
  expect(text).toContain("<sitemapindex");
  expect(response.headers()["cache-control"]).toContain("s-maxage=3600");
  for (let kind = 0; kind < 6; kind++) {
    expect(text).toContain(`${SITE_URL}/sitemap/${kind * 1000}.xml`);
  }
});

test("robots_follows_setting", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  const text = await response.text();
  // Indexing is off by default: everything is closed and no sitemap is advertised.
  expect(text).toMatch(/User-Agent: \*/i);
  expect(text).toMatch(/Disallow: \/\s*$/m);
  expect(text).not.toMatch(/^Allow:/im);
  expect(text).not.toMatch(/Sitemap:/i);
});

test("previews_on_public_pages", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const a = await userOn(page);
  const db = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  const reviewLog = await logTitle(db, {
    titleId: amelie,
    kind: "movie",
    review: "A lovely little film.",
  });
  const listId = await createList(db, `Cozy ${a.username}`, [amelie]);
  must(await db.rpc("save_favorites", { p_media_type: "movie", p_title_ids: [amelie] }));

  // Signed out, the way a link-preview robot sees them.
  const visitor = await browser.newContext();
  const bot = await visitor.newPage();
  try {
    await expectPreview(bot, "/movie/900000003-amelie-reve");
    await expectPreview(bot, "/person/900000010-dana-okafor");
    for (const path of [`/review/${reviewLog}`, `/u/${a.username}`]) {
      await expectPreview(bot, path);
      const image = await ogImage(bot);
      expect(image, path).toMatch(new RegExp(`^${SITE_URL}/card/`));
      // The address points at SITE_URL; fetch the same path from the server under test.
      const card = await visitor.request.get(new URL(image!).pathname + new URL(image!).search);
      expect(card.status(), image!).toBe(200);
      expect(card.headers()["content-type"]).toBe("image/png");
    }
    await bot.goto(`/list/${listId}`);
    const listImage = await ogImage(bot);
    expect(await meta(bot, 'meta[property="og:title"]')).toContain("Cozy");
    expect(listImage).toMatch(new RegExp(`^${SITE_URL}/card/list/${listId}\\?shape=link$`));
    const card = await visitor.request.get(`/card/list/${listId}?shape=link`);
    expect(card.status()).toBe(200);
    // The list page moved to its canonical address with the name in it.
    expect(await meta(bot, 'link[rel="canonical"]', "href")).toMatch(
      new RegExp(`^${SITE_URL}/list/${listId}-`),
    );
  } finally {
    await visitor.close();
  }
});

test("spoiler_preview_hidden", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await userOn(page);
  const db = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  const secret = "The butler did it SPOILERWORD";
  const spoiler = await logTitle(db, {
    titleId: amelie,
    kind: "movie",
    review: secret,
    spoilers: true,
  });

  const visitor = await browser.newContext();
  const bot = await visitor.newPage();
  try {
    await bot.goto(`/review/${spoiler}`);
    for (const selector of [
      'meta[property="og:description"]',
      'meta[name="description"]',
      'meta[name="twitter:description"]',
    ]) {
      const content = (await meta(bot, selector)) ?? "";
      expect(content, selector).not.toContain("SPOILERWORD");
      expect(content, selector).toContain("rated");
    }
    // Nor does the structured data, nor anywhere else in the page's HTML.
    expect(await bot.content()).not.toContain("SPOILERWORD");
  } finally {
    await visitor.close();
  }
});

test("private_never_indexed", async ({ page }) => {
  test.setTimeout(180_000);
  const hidden = await userOn(page);
  const db = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  const reviewLog = await logTitle(db, { titleId: amelie, kind: "movie", review: "Quietly good." });
  const listId = await createList(db, `Secret ${hidden.username}`, [amelie]);
  must(await db.rpc("save_favorites", { p_media_type: "movie", p_title_ids: [amelie] }));
  await setPrivate(db, true);

  // Even the owner, who can see all of it, gets noindex and no card.
  for (const path of [`/u/${hidden.username}`, `/review/${reviewLog}`, `/list/${listId}`]) {
    await page.goto(path);
    await waitForApp(page);
    expect(await meta(page, 'meta[name="robots"]'), path).toMatch(/noindex/);
    expect(await ogImage(page), path).toBeNull();
    // No structured data about a private account either.
    await expect(page.locator('script[type="application/ld+json"]'), path).toHaveCount(0);
  }

  // The sitemap is cached for an hour, so it may not hold anyone made during this test: the
  // positive checks use the seeded public profile and title, and the database rules that keep
  // private, suspended and banned accounts out are tested in supabase/tests/seo_sitemap.test.sql.
  const urls = await sitemapUrls(page);
  expect(urls.some((u) => u.endsWith("/u/alice"))).toBe(true);
  expect(urls.some((u) => u.endsWith("/movie/900000003-amelie-reve"))).toBe(true);
  for (const url of urls) expect(url.startsWith(`${SITE_URL}/`), url).toBe(true);
  expect(urls.some((u) => u.endsWith(`/u/${hidden.username}`))).toBe(false);
  expect(urls.some((u) => u.endsWith(`/review/${reviewLog}`))).toBe(false);
  expect(urls.some((u) => u.includes(`/list/${listId}-`))).toBe(false);
});

test("best_episodes_page", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await userOn(page);
  const first = await apiAs(page.context());
  const harbor = await titleId(first, "tv", HARBOR_TMDB);
  const showPath = "/tv/900000002-harbor-lights";
  await logTitle(first, { titleId: harbor, kind: "show", review: null });
  await saveTop5(first, harbor, [0, 1, 2]);

  const second = await otherUser(browser);
  const secondDb = await apiAs(second.context);
  await logTitle(secondDb, { titleId: harbor, kind: "show", review: null });
  await saveTop5(secondDb, harbor, [1, 0, 3]);

  // Two Top 5s are not enough to rank anything yet.
  await page.goto(`${showPath}/best-episodes`);
  await expect(page.getByText("Not enough fan picks yet. Be one of the first.")).toBeVisible();
  expect(await meta(page, 'meta[name="robots"]')).toMatch(/noindex/);
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);

  const third = await otherUser(browser);
  const thirdDb = await apiAs(third.context);
  await logTitle(thirdDb, { titleId: harbor, kind: "show", review: null });
  await saveTop5(thirdDb, harbor, [1, 2, 4]);

  // With three, the page ranks the episodes exactly like best_episodes().
  const expected = must(await first.rpc("best_episodes", { p_title_id: harbor, p_limit: 10 })) as {
    season_number: number;
    episode_number: number;
    lists_total: number;
    fans: number;
  }[];
  expect(expected[0]?.lists_total).toBe(3);
  await page.goto(`${showPath}/best-episodes`);
  const n = Math.min(5, expected.length);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: `The ${n} best episodes of Harbor Lights, ranked by fans`,
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(
    `The ${n} best episodes of Harbor Lights, ranked by fans · Screenbuff`,
  );
  const rows = page
    .getByRole("list", { name: "Best episodes of Harbor Lights" })
    .getByRole("listitem");
  await expect(rows).toHaveCount(expected.length);
  const codes = (await rows.allInnerTexts()).map((t) => /S\d+ E\d+/.exec(t)?.[0]);
  expect(codes).toEqual(expected.map((e) => `S${e.season_number} E${e.episode_number}`));
  // Each row says how many of the 3 fans picked it (the real count, not a rounded share).
  const texts = await rows.allInnerTexts();
  expected.forEach((e, i) => expect(texts[i]).toContain(`${e.fans} of 3 fans`));

  // Structured data is only written once indexing is on (it is off here); the ItemList itself is
  // covered by lib/seo.test.ts.
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);

  // The show page links here, and a wrong name in the address moves to the right one for good.
  await page.goto(showPath);
  await page.getByRole("link", { name: "See the full fan ranking" }).click();
  await expect(page).toHaveURL(new RegExp(`${showPath}/best-episodes$`));
  const moved = await page.request.get("/tv/900000002-wrong-name/best-episodes", {
    maxRedirects: 0,
  });
  expect(moved.status()).toBe(308);
  expect(moved.headers()["location"]).toContain(`${showPath}/best-episodes`);
});
