import { defineConfig, devices } from "@playwright/test";

// Runs against the local Supabase stack (`pnpm db:start`); see apps/web/.env.example.
// Tests a production build on its own port. (Against `next dev`, Playwright writing its
// trace files inside apps/web makes the dev server reload the page mid-test.)
const isCI = !!process.env.CI;
const PORT = 3100;
// The same build again, with a site key for the bot check at sign-in: one of Cloudflare's published
// test keys (not secret). The key is read when a page is asked for, so one build serves both.
const HUMAN_CHECK_PORT = 3101;
const TURNSTILE_TEST_KEY = "1x00000000000000000000AA";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: isCI ? 1 : 0,
  // GitHub's test machine: one test at a time (two was no faster, PR #15).
  // Tyler's PC: two at a time, light enough not to stutter games.
  workers: isCI ? 1 : 2,
  reporter: isCI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    // A run that was cut short (Ctrl+C) can leave the checks on, and every other test expects them off.
    { name: "checks off first", testMatch: /checks\.setup\.ts$/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /(checks|join)\.(spec|setup|teardown)\.ts$/,
      dependencies: ["checks off first"],
    },
    // The automatic checks and the join step are switches for the whole local database, so these run by themselves once
    // everything else is done, one at a time, and the switches are turned off again whatever happens.
    // Only these: playwright test --project=checks --no-deps
    {
      name: "checks",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /(checks|join)\.spec\.ts$/,
      dependencies: ["chromium"],
      teardown: "checks off",
      fullyParallel: false,
      workers: 1,
    },
    { name: "checks off", testMatch: /checks\.teardown\.ts$/ },
  ],
  // Started in this order: the second one uses the build made by the first.
  webServer: [
    {
      command: `pnpm build && pnpm exec next start --port ${PORT}`,
      url: `http://127.0.0.1:${PORT}/api/health`,
      // Blank even when .env.local has a key: the other tests expect no bot check.
      env: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: "" },
      reuseExistingServer: !isCI,
      timeout: 300_000,
    },
    {
      command: `pnpm exec next start --port ${HUMAN_CHECK_PORT}`,
      url: `http://127.0.0.1:${HUMAN_CHECK_PORT}/api/health`,
      env: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_TEST_KEY },
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
  ],
});
