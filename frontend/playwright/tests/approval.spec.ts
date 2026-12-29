/**
 * Playwright E2E – Approval Queue
 */
import { test, expect, waitForAppReady } from "../fixtures";

test.describe("Approval Queue", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/approval");
    await waitForAppReady(page);
    // Wait for page-level loading spinner
    await page
      .locator(".animate-spin")
      .first()
      .waitFor({ state: "hidden", timeout: 15_000 })
      .catch(() => {});
  });

  test("renders the Approval Queue heading", async ({ page }) => {
    await expect(
      page.locator("h1").filter({ hasText: /approval queue/i })
    ).toBeVisible({ timeout: 15_000 });
  });

  test("renders at least one order card from the API", async ({ page }) => {
    // Wait for at least one data row to appear in the table
    await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 15_000 });
  });

  test("clicking an order card opens the detail modal", async ({ page }) => {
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
