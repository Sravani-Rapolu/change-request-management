/**
 * Network Planning Module MSAL Configuration
 * 
 * Separate MSAL instance for Network Planning module authentication.
 * This allows independent group-based access control per the mentor's recommendation:
 * "Each module can independently request app permission and module access permission."
 */

import type {
  Configuration,
  IPublicClientApplication,
  LogLevel,
} from "@azure/msal-browser";
import type { NetworkPlanningAuthSettings } from "./serverAuthConfig";

let settingsPromise: Promise<NetworkPlanningAuthSettings> | null = null;

export async function loadNetworkPlanningAuthSettings(): Promise<NetworkPlanningAuthSettings> {
  if (!settingsPromise) {
    settingsPromise = fetch(
      `/network-planning-auth/config?origin=${encodeURIComponent(window.location.origin)}`,
      { cache: "no-store" },
    ).then(async (response) => {
      if (!response.ok) throw new Error("Unable to load Network Planning authentication configuration");
      return await response.json() as NetworkPlanningAuthSettings;
    }).catch((error: unknown) => {
      settingsPromise = null;
      throw error;
    });
  }
  return settingsPromise;
}

const tenantId = process.env.NEXT_PUBLIC_AZURE_TENANT_ID ?? "";
const authority =
  process.env.NEXT_PUBLIC_AZURE_AUTHORITY ??
  `https://login.microsoftonline.com/${tenantId}`;

/**
 * Login request scopes for Network Planning
 * - openid: Required for ID token with claims
 * - profile: Required for user profile info
 * 
 * Note: User.Read is intentionally NOT included to avoid admin approval dialog.
 * Groups claim is included in the ID token automatically without User.Read scope.
 */
export const networkPlanningLoginRequest = {
  scopes: ["openid", "profile"],
} as const;

/**
 * Get Network Planning MSAL configuration
 */
export function getNetworkPlanningMsalConfig(
  logLevel: LogLevel,
  settings: NetworkPlanningAuthSettings,
): Configuration {
  if (!settings.clientId?.trim()) {
    throw new Error("Network Planning client ID must be configured");
  }

  return {
    auth: {
      clientId: settings.clientId,
      authority,
      redirectUri:
        typeof window !== "undefined"
          ? `${window.location.origin}/network-planning-auth/callback`
          : "/network-planning-auth/callback",
      postLogoutRedirectUri:
        typeof window !== "undefined" ? window.location.origin : "/",
    },
    cache: {
      cacheLocation: "sessionStorage",
    },
    system: {
      loggerOptions: {
        logLevel,
        piiLoggingEnabled: false,
      },
    },
  };
}

/**
 * Singleton MSAL instance for Network Planning module
 */
let instancePromise: Promise<IPublicClientApplication> | null = null;

/**
 * Create or get the Network Planning MSAL instance
 */
export async function createNetworkPlanningMsalInstance(): Promise<IPublicClientApplication> {
  if (!instancePromise) {
    instancePromise = import("@azure/msal-browser").then(
      async ({ LogLevel, PublicClientApplication }) => {
        const settings = await loadNetworkPlanningAuthSettings();
        const instance = new PublicClientApplication(
          getNetworkPlanningMsalConfig(LogLevel.Warning, settings),
        );
        await instance.initialize();
        return instance;
      },
    ).catch((error: unknown) => {
      instancePromise = null;
      throw error;
    });
  }

  return instancePromise;
}
