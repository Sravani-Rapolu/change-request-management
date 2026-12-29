import axios from "axios";
import { createMsalInstance, loginRequest, ensureRedirectHandled, isInteractionAllowed } from "./msal-config";
import { InteractionRequiredAuthError } from "@azure/msal-browser";
import { useAppStore } from "@disconnect/store";

const apiScopes: string[] = process.env.NEXT_PUBLIC_API_SCOPES
  ? process.env.NEXT_PUBLIC_API_SCOPES.split(",").map((s) => s.trim())
  : [...loginRequest.scopes];

export async function acquireToken(): Promise<string> {
  // Wait for redirect processing to complete before any token work
  await ensureRedirectHandled();

  const msalInstance = await createMsalInstance();
  const account =
    msalInstance.getActiveAccount() ?? msalInstance.getAllAccounts()[0];

  if (!account) {
    if (!isInteractionAllowed()) {
      throw new Error("MSAL interaction in progress. Cannot redirect.");
    }
    await msalInstance.loginRedirect({ scopes: apiScopes });
    throw new Error("No active MSAL account. Redirecting to login.");
  }

  try {
    const response = await msalInstance.acquireTokenSilent({
      scopes: apiScopes,
      account,
    });
    return response.accessToken;
  } catch (error) {
    // Only redirect for interaction-required errors; rethrow others (network, etc.)
    if (error instanceof InteractionRequiredAuthError) {
      if (!isInteractionAllowed()) {
        throw new Error("MSAL interaction in progress. Cannot redirect.");
      }
      await msalInstance.acquireTokenRedirect({ scopes: apiScopes });
      throw new Error("Token expired. Redirecting to re-authenticate.");
    }
    throw error;
  }
}

const httpClient = axios.create({
  headers: { "Content-Type": "application/json" },
  timeout: 30000,
});

// @ts-expect-error -- axios typings in this project expect a sync/IPromise interceptor, but token acquisition is async.
httpClient.interceptors.request.use(async (config) => {
  const { setLoading } = useAppStore.getState();
  setLoading(true);

  try {
    const token = await acquireToken();
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  } catch {
    // acquireToken already triggered a redirect
  }
  return config;
});

httpClient.interceptors.response.use(
  (response) => {
    const { setLoading } = useAppStore.getState();
    setLoading(false);
    return response;
  },
  async (error: unknown) => {
    const { setLoading } = useAppStore.getState();
    setLoading(false);
    const axiosError = error as { response?: { status?: number }; code?: string; message?: string };

    // Handle network errors specifically
    if (!axiosError.response) {
      // Network error, timeout, or server not reachable
      if (axiosError.code === 'ERR_NETWORK') {
        axiosError.message = 'Network connection failed. Please check your internet connection.';
      } else if (axiosError.code === 'ECONNREFUSED') {
        axiosError.message = 'Unable to connect to server. Service may be down.';
      } else if (axiosError.code === 'TIMEOUT' || axiosError.code === 'ERR_TIMEOUT') {
        axiosError.message = 'Request timed out. Server is taking too long to respond.';
      } else {
        axiosError.message = 'Network error. Please check your connection and try again.';
      }
      return Promise.reject(error);
    }

    // Handle authentication errors
    if (axiosError.response?.status === 401 || axiosError.response?.status === 403) {
      try {
        if (isInteractionAllowed()) {
          const msalInstance = await createMsalInstance();
          await msalInstance.acquireTokenRedirect({ scopes: apiScopes });
        }
      } catch {
        if (typeof window !== "undefined") {
          window.location.href = "/";
        }
      }
    }
    
    return Promise.reject(error);
  }
);

export default httpClient;

export async function authFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const token = await acquireToken();
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(input, { ...init, headers });

  if (response.status === 401 || response.status === 403) {
    try {
      if (isInteractionAllowed()) {
        const msalInstance = await createMsalInstance();
        await msalInstance.acquireTokenRedirect({ scopes: apiScopes });
      }
    } catch {
      if (typeof window !== "undefined") {
        window.location.href = "/";
      }
    }
  }

  return response;
}
