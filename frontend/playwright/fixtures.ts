/**
 * Playwright shared fixture that:
 *  1. Injects sessionStorage keys so ProtectedGate lets the page render.
 *  2. Stubs all READ API calls with local mock data so tests work without
 *     a live backend (the real API may be unreachable in CI / local dev).
 *  3. Intercepts all WRITE endpoints (approve_validation, retry_validation,
 *     download_scrub_template) so tests never mutate real data.
 *  4. Stubs CopilotKit / LangGraph endpoints so the AI agent is never called
 *     and no CopilotKit cloud service is reached during tests.
 *  5. Disables CSS animations / transitions so elements are immediately stable.
 */
import { test as base, Page } from "@playwright/test";
import fs from "fs";
import path from "path";

// ── Load mock data once at module level (synchronous, runs in Node.js context)
const _mockDir = path.join(__dirname, "..", "public", "mock");
const _approvalMock  = JSON.parse(fs.readFileSync(path.join(_mockDir, "approval-queue.json"),  "utf-8"));
const _exceptionMock = JSON.parse(fs.readFileSync(path.join(_mockDir, "exception-queue.json"), "utf-8"));
const _completedMock = JSON.parse(fs.readFileSync(path.join(_mockDir, "completed-queue.json"), "utf-8"));

export { expect } from "@playwright/test";

/**
 * Wait until the app is fully initialised and all loading spinners have gone.
 * Call this in every test's beforeEach right after page.goto().
 */
export async function waitForAppReady(page: Page, timeout = 25_000) {
  // 1. Wait for MSAL/Providers "Initialising…" overlay to disappear
  await page
    .getByText("Initializing...")
    .waitFor({ state: "hidden", timeout })
    .catch(() => {});

  // 2. Wait for DashboardLayout "Loading dashboard…" overlay to disappear
  await page
    .getByText("Loading dashboard...")
    .waitFor({ state: "hidden", timeout })
    .catch(() => {});

  // 3. Wait for ProtectedGate "Verifying access…" overlay to disappear
  await page
    .getByText("Verifying access...")
    .waitFor({ state: "hidden", timeout })
    .catch(() => {});
}

export const test = base.extend({
  page: async ({ page }, use) => {
    // ── 1. Pre-populate sessionStorage before any page script runs ──────────
    await page.addInitScript(() => {
      sessionStorage.setItem("selectedRole", "order-entry");
      sessionStorage.setItem("selectedNetwork", "GREEN");
    });

    // ── 2. Disable CSS animations/transitions so elements are immediately stable
    await page.addInitScript(() => {
      const s = document.createElement("style");
      s.textContent = "*, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; }";
      document.head.appendChild(s);
    });

    // ── 2. Read API calls pass through to the real backend ─────────────────
    //       NEXT_PUBLIC_API_URL in .env.development determines where they go.

    // ── 3. Stub READ dashboard endpoints with local mock data ───────────────
    await page.route("**/dashboard/get_approval_queue**", (route) =>
      route.fulfill({ status: 200, json: _approvalMock })
    );
    await page.route("**/dashboard/get_exception_queue**", (route) =>
      route.fulfill({ status: 200, json: _exceptionMock })
    );
    await page.route("**/dashboard/get_completed_tickets**", (route) =>
      route.fulfill({ status: 200, json: _completedMock })
    );
    // Ticket details: return the first approval item as a stand-in
    await page.route("**/dashboard/get_ticket_details**", (route) =>
      route.fulfill({ status: 200, json: _approvalMock.approval_queue[0] })
    );

    // ── 4. Intercept mutating (write) endpoints so tests never modify real data
    await page.route("**/api/dashboard/approve_validation**", (route) =>
      route.fulfill({ status: 200, json: { success: true, message: "Intercepted by Playwright – no real data modified" } })
    );
    await page.route("**/api/dashboard/retry_validation**", (route) =>
      route.fulfill({ status: 200, json: { success: true, message: "Intercepted by Playwright – no real data modified" } })
    );
    await page.route("**/api/dashboard/download_scrub_template**", (route) =>
      route.fulfill({ status: 200, json: { success: true } })
    );

    // ── 5. Stub CopilotKit / LangGraph so no AI agent calls reach the backend
    // Threads list (polled on mount by CopilotKit)
    await page.route("**/api/copilotkit/threads**", (route) =>
      route.fulfill({ status: 200, json: [] })
    );
    // Main endpoint – return an empty JSON response that CopilotKit accepts without crashing
    await page.route("**/api/copilotkit**", (route) =>
      route.fulfill({ status: 200, json: { messages: [] } })
    );
    // CopilotKit cloud services (announcements, license verifier)
    await page.route("**copilotkit.ai/**", (route) =>
      route.fulfill({ status: 200, json: {} })
    );

    await use(page);
  },
});

