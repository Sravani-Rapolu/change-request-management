jest.mock("axios", () => {
  let requestHandler: any;
  let responseSuccess: any;
  let responseError: any;

  const instance = {
    interceptors: {
      request: {
        use: jest.fn((fn: any) => {
          requestHandler = fn;
        }),
      },
      response: {
        use: jest.fn((s: any, e: any) => {
          responseSuccess = s;
          responseError = e;
        }),
      },
    },
    get: jest.fn(),
    post: jest.fn(),
  };

  const create = jest.fn(() => instance);

  return {
    __esModule: true,
    default: { create },
    create,
    __getHandlers: () => ({ requestHandler, responseSuccess, responseError }),
    __getInstance: () => instance,
  };
});

jest.mock("../msal-config", () => ({
  createMsalInstance: jest.fn(),
  ensureRedirectHandled: jest.fn(() => Promise.resolve()),
  isInteractionAllowed: jest.fn(() => true),
  loginRequest: { scopes: ["scope.one"] },
}));

jest.mock("@azure/msal-browser", () => ({
  InteractionRequiredAuthError: class InteractionRequiredAuthError extends Error {},
}));

jest.mock("@disconnect/store", () => ({
  useAppStore: {
    getState: jest.fn(() => ({ setLoading: jest.fn() })),
  },
}));

import axios from "axios";
import { InteractionRequiredAuthError } from "@azure/msal-browser";
import {
  createMsalInstance,
  ensureRedirectHandled,
  isInteractionAllowed,
} from "../msal-config";
import httpClient, { acquireToken, authFetch } from "../httpClient";

describe("httpClient utilities", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("acquireToken returns access token from acquireTokenSilent", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => ({ username: "u" }),
      getAllAccounts: () => [],
      acquireTokenSilent: jest.fn().mockResolvedValue({ accessToken: "token-1" }),
    });

    await expect(acquireToken()).resolves.toBe("token-1");
    expect(ensureRedirectHandled).toHaveBeenCalled();
  });

  it("acquireToken redirects to login when no account and interaction is allowed", async () => {
    const loginRedirect = jest.fn().mockResolvedValue(undefined);

    (isInteractionAllowed as jest.Mock).mockReturnValue(true);
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => null,
      getAllAccounts: () => [],
      loginRedirect,
    });

    await expect(acquireToken()).rejects.toThrow("No active MSAL account. Redirecting to login.");
    expect(loginRedirect).toHaveBeenCalled();
  });

  it("acquireToken throws interaction in progress when no account and interaction is blocked", async () => {
    (isInteractionAllowed as jest.Mock).mockReturnValue(false);
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => null,
      getAllAccounts: () => [],
      loginRedirect: jest.fn(),
    });

    await expect(acquireToken()).rejects.toThrow("MSAL interaction in progress. Cannot redirect.");
  });

  it("acquireToken redirects when silent token requires interaction", async () => {
    const acquireTokenRedirect = jest.fn().mockResolvedValue(undefined);

    (isInteractionAllowed as jest.Mock).mockReturnValue(true);
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => ({ username: "u" }),
      getAllAccounts: () => [],
      acquireTokenSilent: jest.fn().mockRejectedValue(new InteractionRequiredAuthError("interaction")),
      acquireTokenRedirect,
    });

    await expect(acquireToken()).rejects.toThrow("Token expired. Redirecting to re-authenticate.");
    expect(acquireTokenRedirect).toHaveBeenCalled();
  });

  it("authFetch adds bearer token header", async () => {
    (createMsalInstance as jest.Mock).mockResolvedValue({
      getActiveAccount: () => ({ username: "u" }),
      getAllAccounts: () => [],
      acquireTokenSilent: jest.fn().mockResolvedValue({ accessToken: "token-xyz" }),
    });

    const originalFetch = (globalThis as any).fetch;
    const fetchMock = jest.fn().mockResolvedValue({ status: 200 } as Response);
    (globalThis as any).fetch = fetchMock;

    await authFetch("/api/test", { method: "GET" });

    expect(fetchMock).toHaveBeenCalled();
    const call = fetchMock.mock.calls[0];
    const init = call[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer token-xyz");

    (globalThis as any).fetch = originalFetch;
  });

  it("configures axios instance and registers interceptors", () => {
    expect(httpClient).toBeTruthy();
    const axiosModule = jest.requireMock("axios") as any;
    const handlers = axiosModule.__getHandlers();

    expect(handlers.requestHandler).toBeTruthy();
    expect(handlers.responseSuccess).toBeTruthy();
    expect(handlers.responseError).toBeTruthy();
  });
});
