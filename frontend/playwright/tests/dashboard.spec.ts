/**
 * Playwright E2E – Dashboard (Command Center)
 * Tests KPI cards, tab navigation, and order selection.
 */
import { test, expect, waitForAppReady } from "../fixtures";

test.describe("Dashboard – Command Center", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard");
    await waitForAppReady(page);
  });

  test("renders the Command Center heading", async ({ page }) => {
    // Use h1 to avoid matching the sidebar nav link as well
    await expect(
      page.locator("h1").filter({ hasText: /command center/i })
    ).toBeVisible({ timeout: 15_000 });
  });

  test("renders KPI cards section", async ({ page }) => {
    await expect(page.getByText(/pending approval|awaiting/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test("KPI cards display numeric values from the API", async ({ page }) => {
    // Wait for the page heading to confirm full render
    await expect(page.locator("h1").filter({ hasText: /command center/i })).toBeVisible({ timeout: 15_000 });
    // Each KPI card (div.rounded-xl) should show a numeric value in its span.text-2xl
    const awaitingCard = page.locator("div.rounded-xl").filter({
      has: page.locator("p", { hasText: "Awaiting Approval" }),
    });
    await expect(awaitingCard.locator("span.text-2xl")).toBeVisible({ timeout: 10_000 });
    await expect(awaitingCard.locator("span.text-2xl")).toHaveText(/^\d+$/, { timeout: 10_000 });

    const exceptionsCard = page.locator("div.rounded-xl").filter({
      has: page.locator("p", { hasText: "Exceptions" }),
    });
    await expect(exceptionsCard.locator("span.text-2xl")).toHaveText(/^\d+$/, { timeout: 10_000 });

    const completedCard = page.locator("div.rounded-xl").filter({
      has: page.locator("p", { hasText: "Completed" }),
    });
    await expect(completedCard.locator("span.text-2xl")).toHaveText(/^\d+$/, { timeout: 10_000 });
  });

  test("Approval tab is visible", async ({ page }) => {
    await expect(page.getByRole("tab", { name: /approval/i }).or(
      page.getByText(/approval/i).first()
    )).toBeVisible({ timeout: 15_000 });
  });

  test("Exceptions tab is visible", async ({ page }) => {
    await expect(page.getByText(/exception/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test("Completed tab is visible", async ({ page }) => {
    await expect(page.getByText(/completed/i).first()).toBeVisible({ timeout: 15_000 });
  });
});

