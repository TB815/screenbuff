// Share-card images (/card/...): sizes, privacy, spoilers and text that must stay inside the card.
// Accounts are made through the sign-up screens (so they're cleaned up after each test); the
// data behind the cards is then set up straight through the database API as that person, which
// is much quicker than clicking through every screen.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type BrowserContext,
} from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cleanUpAccounts, random } from "./helpers";

const { userOn, otherUser } = cleanUpAccounts();

const SIZES = {
  story: [1080, 1920],
  square: [1080, 1080],
  link: [1200, 630],
} as const;
type Shape = keyof typeof SIZES;
const SHAPES = Object.keys(SIZES) as Shape[];

/** The Supabase address and public key, from the environment (CI) or apps/web/.env.local. */
function supabaseSettings(): { url: string; anonKey: string } {
  let url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  let anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    const file = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    const value = (key: string) =>
      new RegExp(`^${key}=(.*)$`, "m").exec(file)?.[1]?.trim().replace(/^"|"$/g, "");
    url ??= value("NEXT_PUBLIC_SUPABASE_URL");
    anonKey ??= value("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  if (!url || !anonKey) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and _ANON_KEY.");
  return { url, anonKey };
}

/** The signed-in person's access token, read from the browser's Supabase session cookie. */
async function accessToken(context: BrowserContext): Promise<string> {
  const chunks = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split(".")[1] ?? -1) - Number(b.name.split(".")[1] ?? -1));
  let raw = chunks.map((c) => c.value).join("");
  if (raw.startsWith("base64-")) raw = Buffer.from(raw.slice(7), "base64url").toString("utf8");
  const token = (JSON.parse(raw) as { access_token?: string }).access_token;
  if (!token) throw new Error("No Supabase session in the cookies.");
  return token;
}

/** A database client acting as the person signed in to this browser window. */
async function apiAs(context: BrowserContext): Promise<{ db: SupabaseClient; token: string }> {
  const { url, anonKey } = supabaseSettings();
  const token = await accessToken(context);
  const db = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { db, token };
}

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

async function titleId(db: SupabaseClient, mediaType: "movie" | "tv", tmdbId: number) {
  const row = must(
    await db.from("titles").select("id").eq("media_type", mediaType).eq("tmdb_id", tmdbId).single(),
  ) as { id: number };
  return row.id;
}

const AMELIE_TMDB = 900000003;
const INTERMISSION_TMDB = 900000001;
const HARBOR_TMDB = 900000002;

/** Logs a title as the signed-in person and returns the log's id. */
async function logTitle(
  db: SupabaseClient,
  input: {
    titleId: number;
    kind: "movie" | "show";
    review: string | null;
    spoilers?: boolean;
    watchedOn?: string;
  },
): Promise<number> {
  const { data: auth } = await db.auth.getUser();
  const row = must(
    await db
      .from("logs")
      .insert({
        user_id: auth.user?.id,
        title_id: input.titleId,
        kind: input.kind,
        watched_on: input.watchedOn ?? new Date().toISOString().slice(0, 10),
        rating: 4.5,
        review: input.review,
        contains_spoilers: input.spoilers ?? false,
      })
      .select("id")
      .single(),
  ) as { id: number };
  return row.id;
}

async function setPrivate(db: SupabaseClient, isPrivate: boolean) {
  const { data: auth } = await db.auth.getUser();
  must(
    await db
      .from("profiles")
      .update({ is_private: isPrivate })
      .eq("id", auth.user?.id ?? ""),
  );
}

/** Width and height from a PNG's header (the IHDR chunk, bytes 16 to 23). */
function pngSize(body: Buffer): [number, number] {
  expect(body.subarray(1, 4).toString("latin1")).toBe("PNG");
  return [body.readUInt32BE(16), body.readUInt32BE(20)];
}

async function expectCard(response: APIResponse, shape: Shape = "story", sample?: string) {
  expect(response.status(), response.url()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  const body = await response.body();
  expect(pngSize(body)).toEqual(SIZES[shape]);
  // CARD_SAMPLES=<folder> keeps a copy of each card, to look at the layouts by eye.
  const folder = process.env.CARD_SAMPLES;
  if (folder && sample) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${sample}-${shape}.png`), body);
  }
}

async function expectHidden(response: APIResponse) {
  expect(response.status(), response.url()).toBe(404);
  expect((await response.body()).length).toBe(0);
}

/** A window with nobody signed in. */
async function signedOut(
  browser: Browser,
): Promise<{ request: APIRequestContext; close: () => Promise<void> }> {
  const context = await browser.newContext();
  return { request: context.request, close: () => context.close() };
}

test("card_sizes", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const a = await userOn(page);
  const { db } = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  const intermission = await titleId(db, "movie", INTERMISSION_TMDB);
  const harbor = await titleId(db, "tv", HARBOR_TMDB);

  const reviewLog = await logTitle(db, { titleId: amelie, kind: "movie", review: "Lovely." });
  const showLog = await logTitle(db, { titleId: harbor, kind: "show", review: "Salty." });
  const episodes = must(
    await db.from("episodes").select("id").eq("title_id", harbor).order("id").limit(3),
  ) as { id: number }[];
  must(
    await db.rpc("save_top5", {
      p_title_id: harbor,
      p_picks: episodes.map((e) => ({ episode_id: e.id, note: null })),
    }),
  );
  const listId = must(
    await db.rpc("create_list", {
      p_name: `Cozy ${random()}`,
      p_ranked: false,
      p_collaborative: false,
    }),
  ) as number;
  for (const id of [amelie, intermission]) {
    must(await db.rpc("add_to_list", { p_list_id: listId, p_title_id: id }));
  }
  must(
    await db.rpc("save_favorites", { p_media_type: "movie", p_title_ids: [amelie, intermission] }),
  );
  // Last year's Wrapped is always open.
  const lastYear = new Date().getFullYear() - 1;
  await logTitle(db, {
    titleId: intermission,
    kind: "movie",
    review: null,
    watchedOn: `${lastYear}-06-15`,
  });

  const visitor = await signedOut(browser);
  try {
    const publicPaths = [
      `/card/review/${reviewLog}`,
      `/card/top5/${showLog}`,
      `/card/list/${listId}`,
      `/card/favorites/${a.username}/movie`,
    ];
    for (const path of publicPaths) {
      for (const shape of SHAPES) {
        const response = await visitor.request.get(`${path}?shape=${shape}`);
        await expectCard(response, shape, path.split("/")[2]);
        expect(response.headers()["cache-control"]).toBe("public, max-age=300, s-maxage=300");
      }
    }
    // No shape means story.
    await expectCard(await visitor.request.get(`/card/review/${reviewLog}`), "story");
    expect(
      (await visitor.request.get(`/card/review/${reviewLog}`)).headers()["content-disposition"],
    ).toBe('inline; filename="screenbuff-review.png"');

    // Wrapped needs the sign-in (here the browser's cookies) and is never cached.
    for (const shape of SHAPES) {
      const response = await page.request.get(`/card/wrapped/${lastYear}/1?shape=${shape}`);
      await expectCard(response, shape, "wrapped");
      expect(response.headers()["cache-control"]).toBe("private, no-store");
    }
    // Drawn with a sign-in, a public card isn't cached either.
    const mine = await page.request.get(`/card/review/${reviewLog}?shape=square`);
    await expectCard(mine, "square");
    expect(mine.headers()["cache-control"]).toBe("private, no-store");

    // Out of range, no such thing, or not that kind of log: 404.
    await expectHidden(await page.request.get(`/card/wrapped/${lastYear}/99`));
    await expectHidden(await page.request.get(`/card/wrapped/${lastYear + 5}/1`));
    await expectHidden(await page.request.get(`/card/wrapped/1999/1`));
    await expectHidden(await page.request.get(`/card/wrapped/2101/1`));
    await expectHidden(await visitor.request.get(`/card/review/999999999`));
    await expectHidden(await visitor.request.get(`/card/review/abc`));
    await expectHidden(await visitor.request.get(`/card/top5/${reviewLog}`));
    await expectHidden(await visitor.request.get(`/card/favorites/${a.username}/tv`));
    await expectHidden(await visitor.request.get(`/card/favorites/nobody_${random()}/movie`));
    await expectHidden(await visitor.request.get(`/card/list/999999999`));
  } finally {
    await visitor.close();
  }
});

test("cards_follow_privacy", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const a = await userOn(page);
  const owner = await apiAs(page.context());
  const amelie = await titleId(owner.db, "movie", AMELIE_TMDB);
  const logId = await logTitle(owner.db, { titleId: amelie, kind: "movie", review: "Mine." });
  const path = `/card/review/${logId}?shape=square`;

  const b = await otherUser(browser); // will follow A
  const c = await otherUser(browser); // never follows A
  const follower = await apiAs(b.context);
  const stranger = await apiAs(c.context);

  const visitor = await signedOut(browser);
  try {
    await expectCard(await visitor.request.get(path), "square");

    // A goes private: hidden from signed-out visitors and non-followers.
    await setPrivate(owner.db, true);
    await expectHidden(await visitor.request.get(path));
    await expectHidden(await c.page.request.get(path));
    await expectHidden(
      await visitor.request.get(path, {
        headers: { Authorization: `Bearer ${stranger.token}` },
      }),
    );
    // Wrapped is never anyone's but your own, and needs a sign-in.
    expect((await visitor.request.get(`/card/wrapped/2026/1`)).status()).toBe(401);
    // A made-up token is treated as no sign-in at all.
    expect(
      (
        await visitor.request.get(`/card/wrapped/2026/1`, {
          headers: { Authorization: "Bearer not-a-real-token" },
        })
      ).status(),
    ).toBe(401);

    // B asks to follow and A approves: B (cookie) can see it now.
    must(await follower.db.rpc("follow_user", { p_username: a.username }));
    await expectHidden(await b.page.request.get(path));
    must(await owner.db.rpc("answer_follow_request", { p_username: b.username, p_accept: true }));
    const seen = await b.page.request.get(path);
    await expectCard(seen, "square");
    expect(seen.headers()["cache-control"]).toBe("private, no-store");

    // The owner, from the phone app (a bearer token, no cookies).
    const own = await visitor.request.get(path, {
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    await expectCard(own, "square");
    expect(own.headers()["cache-control"]).toBe("private, no-store");

    // A blocked pair can't see each other's cards, either way round.
    await setPrivate(owner.db, false);
    await expectCard(await c.page.request.get(path), "square");
    const strangerLog = await logTitle(stranger.db, {
      titleId: amelie,
      kind: "movie",
      review: "Theirs.",
    });
    const strangerPath = `/card/review/${strangerLog}?shape=square`;
    await expectCard(await page.request.get(strangerPath), "square");
    must(await owner.db.rpc("block_user", { p_username: c.username }));
    await expectHidden(await c.page.request.get(path));
    await expectHidden(await page.request.get(strangerPath));
    await expectHidden(await c.page.request.get(`/card/favorites/${a.username}/movie`));
    // Still public for everyone else.
    await expectCard(await visitor.request.get(path), "square");
  } finally {
    await visitor.close();
  }
});

test("cards_hide_spoilers", async ({ page, browser }) => {
  await userOn(page);
  const { db } = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  // The text itself never reaches the layout (see lib/cards/props.test.ts); the card still draws.
  const logId = await logTitle(db, {
    titleId: amelie,
    kind: "movie",
    review: `She was dreaming the whole time ${random()}`,
    spoilers: true,
  });
  const visitor = await signedOut(browser);
  try {
    for (const shape of SHAPES) {
      const response = await visitor.request.get(`/card/review/${logId}?shape=${shape}`);
      await expectCard(response, shape, "review-spoiler");
    }
  } finally {
    await visitor.close();
  }
});

test("card_text_fits", async ({ page, browser }) => {
  test.setTimeout(180_000);
  // A username at the 20-character limit.
  const username = `e2e_${random()}${random()}${random()}`.slice(0, 20);
  const a = await userOn(page, username);
  expect(a.username).toHaveLength(20);
  const { db } = await apiAs(page.context());
  const amelie = await titleId(db, "movie", AMELIE_TMDB);
  const intermission = await titleId(db, "movie", INTERMISSION_TMDB);

  const mixed = "Loved it 😀👩‍👩‍👧🎬 مرحبا بكم في السينما ";
  const huge = `${mixed}${"Supercalifragilistic ".repeat(1000)}`.slice(0, 20_000);
  const longLog = await logTitle(db, { titleId: amelie, kind: "movie", review: huge });
  const arabicLog = await logTitle(db, {
    titleId: intermission,
    kind: "movie",
    review: "هذا الفيلم رائع جدا ".repeat(20),
  });
  // The longest list name the database allows, as one unbroken word.
  const listId = must(
    await db.rpc("create_list", {
      p_name: "W".repeat(100),
      p_ranked: false,
      p_collaborative: false,
    }),
  ) as number;
  must(await db.rpc("add_to_list", { p_list_id: listId, p_title_id: amelie }));
  // Emoji (with a skin tone, a flag and a family) and Latin Extended letters, drawn from the
  // bundled files with no network call.
  const emojiLog = await logTitle(db, {
    titleId: amelie,
    kind: "movie",
    review: "Like Tōkyō Story by way of Kieślowski, shot in Łódź. Loved it 😍👍🏽🇺🇸👩‍👩‍👧",
  });

  const visitor = await signedOut(browser);
  try {
    // The seeded titles have no poster, so every card here draws the coloured title block.
    const cards = [
      [`/card/review/${longLog}`, "fits-long-review"],
      [`/card/review/${arabicLog}`, "fits-arabic-review"],
      [`/card/list/${listId}`, "fits-long-list-name"],
      [`/card/review/${emojiLog}`, "fits-emoji-latin-ext"],
    ] as const;
    for (const [path, sample] of cards) {
      for (const shape of SHAPES) {
        await expectCard(await visitor.request.get(`${path}?shape=${shape}`), shape, sample);
      }
    }
  } finally {
    await visitor.close();
  }
});

/** The seeded staff account (supabase/seed.sql), signed in with its seed password. */
async function staffApi(): Promise<SupabaseClient> {
  const { url, anonKey } = supabaseSettings();
  const db = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await db.auth.signInWithPassword({
    email: "e2e_staff@example.test",
    password: "password123",
  });
  if (error) throw new Error(error.message);
  return db;
}

test("cards_follow_moderation", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const a = await userOn(page);
  const owner = await apiAs(page.context());
  const amelie = await titleId(owner.db, "movie", AMELIE_TMDB);
  const intermission = await titleId(owner.db, "movie", INTERMISSION_TMDB);
  const removedLog = await logTitle(owner.db, {
    titleId: amelie,
    kind: "movie",
    review: `Rude words ${random()}`,
  });
  const keptLog = await logTitle(owner.db, {
    titleId: intermission,
    kind: "movie",
    review: `Fine words ${random()}`,
  });

  const b = await otherUser(browser); // follows A, and reports
  const follower = await apiAs(b.context);
  must(await follower.db.rpc("follow_user", { p_username: a.username }));
  const staff = await staffApi();

  const visitor = await signedOut(browser);
  let suspension: number | null = null;
  try {
    // A moderator removes one review's text: its card is still drawn, rating only.
    must(
      await follower.db.rpc("report_content", {
        p_kind: "review",
        p_id: String(removedLog),
        p_reason: "harassment",
        p_note: null,
      }),
    );
    must(
      await staff.rpc("mod_act", {
        p_case_key: `review:${removedLog}`,
        p_remove: true,
        p_strike: null,
        p_reason: "harassment",
      }),
    );
    const removed = must(
      await owner.db.from("logs").select("review").eq("id", removedLog).single(),
    ) as { review: string | null };
    expect(removed.review).toBeNull();
    await expectCard(
      await visitor.request.get(`/card/review/${removedLog}?shape=square`),
      "square",
      "review-removed",
    );

    // A is suspended: their cards are gone for signed-out visitors and for followers.
    const keptPath = `/card/review/${keptLog}?shape=square`;
    await expectCard(await b.page.request.get(keptPath), "square");
    must(
      await follower.db.rpc("report_content", {
        p_kind: "review",
        p_id: String(keptLog),
        p_reason: "spam",
        p_note: null,
      }),
    );
    suspension = must(
      await staff.rpc("mod_act", {
        p_case_key: `review:${keptLog}`,
        p_remove: false,
        p_strike: "suspend",
        p_reason: "spam",
      }),
    ) as number;
    await expectHidden(await visitor.request.get(keptPath));
    await expectHidden(await b.page.request.get(keptPath));
    await expectHidden(await visitor.request.get(`/card/review/${removedLog}`));
  } finally {
    await visitor.close();
    // Lift the suspension, so the clean-up after the test can sign in and delete the account.
    if (suspension !== null) must(await staff.rpc("mod_undo", { p_action_id: suspension }));
  }
});
