import { truncate, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { letterboxdZip, readFixture, zipFiles } from "../../../packages/importers/src/test-helpers";
import {
  AMELIE,
  claim,
  cleanUpAccounts,
  deleteAccount,
  newEmail,
  openLogDialog,
  random,
  rate,
  signInWithCode,
  waitForApp,
} from "./helpers";

// The zip reader lives in the db package's own node_modules, so load it from there.
const { unzipSync, strFromU8 } = createRequire(
  new URL("../../../packages/db/package.json", import.meta.url),
)("fflate") as {
  unzipSync: (zip: Uint8Array) => Record<string, Uint8Array>;
  strFromU8: (bytes: Uint8Array) => string;
};

const accounts = cleanUpAccounts();

async function chooseFile(
  page: Page,
  source: "Letterboxd" | "IMDb" | "Trakt",
  file: { name: string; mimeType: string; buffer: Buffer },
) {
  // Each source card has its own hidden file input, named after the source.
  await page.getByLabel(`${source} export file`).setInputFiles(file);
}

const zipOf = (bytes: Uint8Array) => ({
  name: "export.zip",
  mimeType: "application/zip",
  buffer: Buffer.from(bytes),
});

test("letterboxd_import_end_to_end", async ({ page }) => {
  const me = await accounts.userOn(page);
  await page.goto("/settings/import");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Import your history" })).toBeVisible();

  await chooseFile(page, "Letterboxd", zipOf(letterboxdZip()));
  await expect(page.getByText(/^Done! \d+ added to Screenbuff\./)).toBeVisible({ timeout: 45_000 });

  await page.goto(`/u/${me.username}?tab=diary`);
  await expect(
    page.getByRole("button", { name: /^The Long Intermission, film.*imported$/ }),
  ).toBeVisible();

  // Coming back to the page shows the finished job again.
  await page.goto("/settings/import");
  await expect(page.getByText(/^Done! \d+ added to Screenbuff\./)).toBeVisible();
});

test("unmatched_find_and_skip", async ({ page }) => {
  await accounts.userOn(page);
  const unknownA = `Zzqx Imaginary Reel ${random()}`;
  const unknownB = `Zzqx Phantom Cut ${random()}`;
  const diary =
    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n" +
    `2026-03-02,${unknownA},1931,,3,,,2026-03-01\n` +
    `2026-03-03,${unknownB},1932,,2,,,2026-03-02\n`;
  await page.goto("/settings/import");
  await waitForApp(page);
  await chooseFile(page, "Letterboxd", zipOf(zipFiles({ "diary.csv": diary })));

  await expect(page.getByText(/needs? a hand/)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(unknownA, { exact: true })).toBeVisible();
  await expect(page.getByText(unknownB, { exact: true })).toBeVisible();

  // Skip one: it leaves the list.
  await page.getByRole("button", { name: `Skip ${unknownB}` }).click();
  await expect(page.getByText(unknownB, { exact: true })).toBeHidden();

  // Find the other by hand.
  await page.getByRole("button", { name: `Find ${unknownA}` }).click();
  const dialog = page.getByRole("dialog", { name: "Find the right title" });
  await dialog.getByRole("searchbox").fill("amelie");
  await dialog.getByRole("button", { name: /^Amélie Rêve/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(unknownA, { exact: true })).toBeHidden({ timeout: 30_000 });
});

test("wrong_file_message", async ({ page }) => {
  await accounts.userOn(page);
  await page.goto("/settings/import");
  await waitForApp(page);
  await chooseFile(page, "Letterboxd", {
    name: "imdb-ratings.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(readFixture("imdb-ratings.csv")),
  });
  await expect(
    page.getByText("That doesn't look like a Letterboxd export. Check you picked the right file."),
  ).toBeVisible();
});

test("too_big_file_message", async ({ page }) => {
  await accounts.userOn(page);
  await page.goto("/settings/import");
  await waitForApp(page);
  // Playwright refuses buffers over 50 MB, so pick a real (empty, sparse) file instead.
  const huge = test.info().outputPath("huge.zip");
  await writeFile(huge, "");
  await truncate(huge, 50 * 1024 * 1024 + 1);
  await page.getByLabel("Letterboxd export file").setInputFiles(huge);
  await expect(
    page.getByText(
      "That file is over 50 MB. Export again, or try the separate files inside the .zip.",
    ),
  ).toBeVisible();
});

test("export_download", async ({ page }) => {
  await accounts.userOn(page);
  await page.goto(AMELIE);
  const dialog = await openLogDialog(page);
  await rate(page, 4);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/settings/export");
  await waitForApp(page);
  await expect(page.getByRole("heading", { name: "Download your data" })).toBeVisible();
  await expect(
    page.getByText(
      "Everything you've added to Screenbuff: your diary, reviews, lists and more, as spreadsheets and one JSON file.",
    ),
  ).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^screenbuff-export-\d{4}-\d{2}-\d{2}\.zip$/);

  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  const entries = unzipSync(new Uint8Array(Buffer.concat(chunks)));
  expect(strFromU8(entries["diary.csv"]!)).toContain("Amélie Rêve");
});

test("welcome_import_step_skippable", async ({ page }) => {
  await signInWithCode(page, newEmail());
  await claim(page, `e2e_${random()}`);
  await expect(page).toHaveURL(/\/welcome\/favorites$/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/welcome\/services$/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();

  await expect(page).toHaveURL(/\/welcome\/import/);
  await expect(page.getByRole("heading", { name: "Coming from Letterboxd?" })).toBeVisible();
  await expect(
    page.getByText("Bring your diary, ratings and watchlist with you. It takes a minute."),
  ).toBeVisible();
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/home$/);

  await deleteAccount(page);
});

test("welcome_import_step_opens_import", async ({ page }) => {
  await signInWithCode(page, newEmail());
  await claim(page, `e2e_${random()}`);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/welcome\/services$/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/welcome\/import/);
  await waitForApp(page);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/import\?from=welcome$/);
  await expect(page.getByRole("heading", { name: "Import your history" })).toBeVisible();

  await deleteAccount(page);
});
