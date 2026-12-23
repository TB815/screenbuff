import { defineConfig, devices } from "@playwright/test";

// Runs against the local Supabase stack (`pnpm db:start`); see apps/web/.env.example.
// Tests a production build on its own port. (Against `next dev`, Playwright writing its
// trace files inside apps/web makes the dev server reload the page mid-test.)
const isCI = !!process.env.CI;
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  retries: isCI ? 1 : 0,
  // GitHub's small private-repo machine: one test at a time (two was no faster, PR #15).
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
      testIgnore: /checks\.(spec|setup|teardown)\.ts$/,
      dependencies: ["checks off first"],
    },
    // The automatic checks are one switch for the whole local database, so these run by themselves once
    // everything else is done, one at a time, and the switch is turned off again whatever happens.
    // Only these: playwright test --project=checks --no-deps
    {
      name: "checks",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /checks\.spec\.ts$/,
      dependencies: ["chromium"],
      teardown: "checks off",
      fullyParallel: false,
      workers: 1,
    },
    { name: "checks off", testMatch: /checks\.teardown\.ts$/ },
  ],
  webServer: {
    command: `pnpm build && pnpm exec next start --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: !isCI,
    timeout: 300_000,
  },
});
