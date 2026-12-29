/**
 * Playwright E2E – Completed Queue
 */
import { test, expect, waitForAppReady } from "../fixtures";

test.describe("Completed Queue", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/completed");
    await waitForAppReady(page);
    // Wait for page-level loading spinner to clear
    await page
      .locator(".animate-spin")
      .first()
      .waitFor({ state: "hidden", timeout: 15_000 })
      .catch(() => {});
  });

  test("renders the Completed Queue heading", async ({ page }) => {
    await expect(
      page.locator("h1").filter({ hasText: /completed queue/i })
    ).toBeVisible({ timeout: 15_000 });
  });

  test("renders at least one completed order from the API", async ({ page }) => {
    // Wait for the page h1 first (confirms data loaded, not just sidebar nav)
    await expect(
      page.locator("h1").filter({ hasText: /completed queue/i })
    ).toBeVisible({ timeout: 15_000 });
    // Wait for at least one data row from the real API
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 10_000 });
  });

  test("clicking a completed order opens the detail view", async ({ page }) => {
    // Click the first available row from the real API response
    const row = page.locator("tbody tr").first();
    await row.waitFor({ timeout: 15_000 });
    await row.click();
    // OrderDetailModal renders as a fixed sliding panel
    await expect(
      page.locator(".fixed.inset-0").first()
    ).toBeVisible({ timeout: 10_000 });
  });
});
