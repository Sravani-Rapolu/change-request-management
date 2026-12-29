jest.mock("@azure/msal-browser", () => ({
  LogLevel: { Info: 2 },
  PublicClientApplication: jest.fn().mockImplementation(() => ({
    initialize: jest.fn().mockResolvedValue(undefined),
    handleRedirectPromise: jest.fn().mockResolvedValue(null),
    getAllAccounts: jest.fn().mockReturnValue([]),
    getActiveAccount: jest.fn().mockReturnValue(null),
    setActiveAccount: jest.fn(),
  })),
}));

import {
  createMsalInstance,
  ensureRedirectHandled,
  getMsalConfig,
  isInteractionAllowed,
  loginRequest,
} from "../msal-config";

describe("msal-config", () => {
  it("builds the MSAL configuration with auth and cache settings", () => {
    const config = getMsalConfig(2);
    expect(config.auth?.clientId).toBeDefined();
    expect(config.auth?.authority).toContain("login.microsoftonline.com");
    expect(config.cache?.cacheLocation).toBe("sessionStorage");
    expect(config.system?.loggerOptions?.piiLoggingEnabled).toBe(false);
    expect(loginRequest.scopes).toEqual(["openid", "profile", "User.Read"]);
  });

  it.each(["/network-planning", "/im-change-ui/incident", "/im-change-ui/change"])(
    "uses the shared callback for %s",
    (pathname) => {
      const originalPath = window.location.pathname;
      try {
        window.history.replaceState({}, "", pathname);
        expect(getMsalConfig(2).auth?.redirectUri).toBe(
          process.env.NEXT_PUBLIC_AZURE_REDIRECT_URI || `${window.location.origin}/auth/callback`
        );
      } finally {
        window.history.replaceState({}, "", originalPath);
      }
    }
  );

  it("logs non-PII messages through the configured callback", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    const callback = getMsalConfig(2).system?.loggerOptions?.loggerCallback;
    callback?.(2, "message", false);
    callback?.(2, "private", true);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  it("creates and caches the MSAL instance", async () => {
    const first = await createMsalInstance();
    const second = await createMsalInstance();
    expect(first).toBe(second);
    expect(first.initialize).toHaveBeenCalled();
  });

  it("handles redirect once and reports interaction allowed", async () => {
    expect(isInteractionAllowed()).toBe(false);
    await ensureRedirectHandled();
    await ensureRedirectHandled();
    expect(isInteractionAllowed()).toBe(true);
  });
});
