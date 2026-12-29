/**
 * Playwright E2E – Analytics Dashboard
 */
import { test, expect, waitForAppReady } from "../fixtures";

test.describe("Analytics Dashboard", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/analytics");
    await waitForAppReady(page);
    // Analytics page fetches data on mount – wait for its own loading spinner
    await page
      .getByText("Loading analytics data...")
      .waitFor({ state: "hidden", timeout: 20_000 })
      .catch(() => {});
  });

  test("renders the Analytics Dashboard heading", async ({ page }) => {
    await expect(
      page.locator("h1").filter({ hasText: /analytics dashboard/i })
    ).toBeVisible({ timeout: 15_000 });
  });

  test("renders the trend chart area", async ({ page }) => {
    await expect(
      page.getByText(/trend|chart|throughput/i).first()
    ).toBeVisible({ timeout: 10_000 });
  });

  test("renders KPI metrics section", async ({ page }) => {
    // Analytics page includes the KPICards component
    await expect(
      page.getByText(/pending approval|awaiting|exception|completed/i).first()
    ).toBeVisible({ timeout: 10_000 });
  });
});

