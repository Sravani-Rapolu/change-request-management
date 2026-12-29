jest.mock("../msal-config", () => ({
  createMsalInstance: jest.fn(),
}));

import { createMsalInstance } from "../msal-config";
import { getUserEmail } from "../getUserEmail";

describe("getUserEmail", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns active account username when available", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => ({ username: "active@example.com" }),
      getAllAccounts: () => [],
    });

    await expect(getUserEmail()).resolves.toBe("active@example.com");
  });

  it("falls back to first account when active account is missing", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => null,
      getAllAccounts: () => [{ username: "fallback@example.com" }],
    });

    await expect(getUserEmail()).resolves.toBe("fallback@example.com");
  });

  it("returns email from idTokenClaims when username is missing", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => null,
      getAllAccounts: () => [{ idTokenClaims: { email: "claims@example.com" } }],
    });

    await expect(getUserEmail()).resolves.toBe("claims@example.com");
  });

  it("returns null when no account exists", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => null,
      getAllAccounts: () => [],
    });

    await expect(getUserEmail()).resolves.toBeNull();
  });

  it("returns null when account has no username and no email claim", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => null,
      getAllAccounts: () => [{ idTokenClaims: {} }],
    });

    await expect(getUserEmail()).resolves.toBeNull();
  });
});
