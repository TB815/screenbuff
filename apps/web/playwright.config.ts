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
  // Two tests at a time. On GitHub this should cut the wait (its default there is one at a
  // time); on Tyler's PC it keeps the load light enough not to stutter games.
  workers: 2,
  reporter: isCI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm build && pnpm exec next start --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: !isCI,
    timeout: 300_000,
  },
});
