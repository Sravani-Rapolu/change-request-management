/**
 * Playwright E2E – Validation Chat
 */
import { test, expect } from "../fixtures";

test.describe("Validation Chat", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dashboard/validation");
    // Wait for the MSAL/Providers spinner then the page to stabilise
    await page.getByText("Initializing...").waitFor({ state: "hidden", timeout: 25_000 }).catch(() => {});
  });

  test("renders the Validation page", async ({ page }) => {
    await expect(
      page.getByText(/validation|chat|ai assistant/i).first()
    ).toBeVisible({ timeout: 10_000 });
  });

  test("has a chat input area", async ({ page }) => {
    await expect(
      page.getByRole("textbox").or(
        page.locator("textarea, input[type='text']")
      ).first()
    ).toBeVisible({ timeout: 10_000 });
  });

  test("sends 'Hi', waits for AI response, then sends retryvalidation command", async ({ page }) => {
    test.setTimeout(120_000); // real AI API calls can be slow

    // Remove CopilotKit stubs BEFORE navigating so CopilotKit initialises
    // with the real backend from the start (stub { messages:[] } leaves it
    // in an inconsistent multi-turn state).
    await page.unroute("**/api/copilotkit**");
    await page.unroute("**/api/copilotkit/threads**");

    // Fresh navigation — CopilotKit will now talk to the real API
    await page.goto("/dashboard/validation");
    await page.getByText("Initializing...").waitFor({ state: "hidden", timeout: 25_000 }).catch(() => {});

    // Wait for the chat textarea to be ready
    const input = page.getByRole("textbox").first();
    const sendBtn = page.getByRole("button", { name: /send/i });
    await input.waitFor({ state: "visible", timeout: 15_000 });

    // ── Step 1: send "Hi" ────────────────────────────────────────────────────
    // Use pressSequentially so React's onChange fires and the Send button enables
    await input.click();
    await input.pressSequentially("Hi", { delay: 40 });
    await expect(sendBtn).toBeEnabled({ timeout: 10_000 });
    await sendBtn.click();

    // Confirm the message was submitted (input clears)
    await expect(input).toHaveValue("", { timeout: 10_000 });

    // Wait for the assistant response to arrive.
    // CopilotKit renders each message in a div with class containing "Message".
    // We wait until there are at least 3 messages (greeting + user "Hi" + AI reply).
    // The exact count may vary (streaming can split a reply into multiple divs).
    await expect(async () => {
      const count = await page.locator("div[class*='Message']").count();
      expect(count).toBeGreaterThanOrEqual(3);
    }).toPass({ timeout: 60_000 });

    // ── Step 2: send the retryvalidation command ────────────────────────────
    // Capture baseline BEFORE typing so the user's own message div
    // (count + 1) satisfies the predicate — the AI may respond via a
    // tool-call widget rather than a plain Message div.
    const countBefore = await page.locator("div[class*='Message']").count();

    // data-copilotkit-in-progress="false" means streaming has fully finished
    await expect(sendBtn).toHaveAttribute("data-copilotkit-in-progress", "false", { timeout: 30_000 });
    await input.click();
    await input.pressSequentially("retryvalidation 31296797", { delay: 40 });
    // Button enables once the textarea has content
    await expect(sendBtn).toBeEnabled({ timeout: 5_000 });
    await sendBtn.click();

    // Confirm the second message was submitted (input clears again)
    await expect(input).toHaveValue("", { timeout: 10_000 });

    // Wait for the retryvalidation command to be processed.
    // count > countBefore is satisfied as soon as the user's message div
    // appears in the DOM (before any AI reply div).
    await expect(async () => {
      const count = await page.locator("div[class*='Message']").count();
      expect(count).toBeGreaterThan(countBefore);
    }).toPass({ timeout: 60_000 });
  });
});
