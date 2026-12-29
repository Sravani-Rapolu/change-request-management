/**
 * Playwright E2E – Home page
 * Tests the role-selection + ecosystem-picker + navigation workflow.
 */
import { test, expect, waitForAppReady } from "../fixtures";

test.describe("Home page – role selection workflow", () => {
  test.beforeEach(async ({ page }) => {
    // Clear stored session so the page starts fresh
    await page.addInitScript(() => {
      sessionStorage.removeItem("selectedRole");
      sessionStorage.removeItem("selectedNetwork");
    });
    await page.goto("/home");
    // Wait for MSAL "Initializing..." overlay to clear
    await waitForAppReady(page);
  });

  test("renders the page title", async ({ page }) => {
    await expect(page.locator("h1, .home-hero__title").first()).toBeVisible({ timeout: 15_000 });
  });

  test("shows role cards", async ({ page }) => {
    await expect(page.getByText("Order Entry", { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  });

  test("selecting a role makes the action bar appear", async ({ page }) => {
    await page.getByText("Order Entry", { exact: true }).first().click();
    // After selecting a role the ecosystem picker / action bar should appear
    await expect(page.getByRole("button", { name: /open dashboard/i })).toBeVisible({ timeout: 10_000 });
  });

  test("selecting Order Entry + GREEN enables the Open Dashboard button", async ({ page }) => {
    await page.getByText("Order Entry", { exact: true }).first().click();
    // Wait for eco buttons to appear, then click GREEN via JS to bypass
    // the Next.js dev toolbar which sits at the bottom of the viewport
    // and intercepts Playwright's pointer-event-based clicks.
    await page.locator(".home-eco-btn--green").waitFor({ state: "visible", timeout: 10_000 });
    await page.locator(".home-eco-btn--green").evaluate(el => (el as HTMLElement).click());
    const btn = page.getByRole("button", { name: /open dashboard/i });
    await expect(btn).toBeEnabled({ timeout: 10_000 });
  });

  test("Open Dashboard navigates to /dashboard", async ({ page }) => {
    await page.getByText("Order Entry", { exact: true }).first().click();
    await page.locator(".home-eco-btn--green").waitFor({ state: "visible", timeout: 10_000 });
    await page.locator(".home-eco-btn--green").evaluate(el => (el as HTMLElement).click());
    // Wait for the Open Dashboard button to become enabled before clicking it
    const openBtn = page.locator(".home-action__btn");
    await expect(openBtn).not.toBeDisabled({ timeout: 10_000 });
    await openBtn.evaluate(el => (el as HTMLElement).click());
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  });
});

