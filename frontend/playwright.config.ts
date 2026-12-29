import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration for browser-visible E2E tests.
 *
 * Run:
 *   npm run test:e2e             → headed (you SEE the browser)
 *   npm run test:e2e:ci          → headless (CI pipelines)
 *   npm run test:e2e:ui          → Playwright interactive UI explorer
 *
 * Auth bypass:
 *   NEXT_PUBLIC_BYPASS_AUTH=true is set on the dedicated test server
 *   (port 3002) so MSAL token acquisition is skipped and all
 *   /api/dashboard/* routes return local mock JSON – no backend needed.
 *
 *   Port 3002 is used deliberately so the tests never conflict with
 *   your normal dev server running on port 3001.
 */
export default defineConfig({
  testDir: "./playwright/tests",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [
    ["html", { outputFolder: "playwright-report", open: "never" }],
    ["list"],
  ],
  use: {
    baseURL: "http://localhost:3002",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      // Default: browser is VISIBLE so you can watch tests run
      name: "chromium",
      use: { ...devices["Desktop Chrome"], headless: false },
    },
    {
      // CI / fast runs: no browser window
      name: "chromium-ci",
      use: { ...devices["Desktop Chrome"], headless: true },
    },
  ],
  webServer: {
    // Starts a DEDICATED test server on port 3002 – never clashes with
    // your normal dev server on port 3001.  dotenv-cli loads
    // .env.development but will NOT override vars already in process.env,
    // so NEXT_PUBLIC_BYPASS_AUTH=true is preserved.
    command: "npx dotenv -e .env.development -- next dev --port 3002",
    url: "http://localhost:3002",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      // Only set the bypass flag – let .env.development supply real MSAL
      // credentials so MSAL can initialise without a fake tenant causing
      // OIDC-metadata fetch failures.
      NEXT_PUBLIC_BYPASS_AUTH: "true",
    },
  },
});
