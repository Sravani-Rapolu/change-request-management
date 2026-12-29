import type {
  Configuration,
  IPublicClientApplication,
  LogLevel,
} from "@azure/msal-browser";
import type { OrderEntryAuthSettings } from "./serverAuthConfig";

let settingsPromise: Promise<OrderEntryAuthSettings> | null = null;

export async function loadOrderEntryAuthSettings(): Promise<OrderEntryAuthSettings> {
  if (!settingsPromise) {
    settingsPromise = fetch(
      `/order-entry-auth/config?origin=${encodeURIComponent(window.location.origin)}`,
      { cache: "no-store" },
    ).then(async (response) => {
      if (!response.ok) throw new Error("Unable to load Order Entry authentication configuration");
      return await response.json() as OrderEntryAuthSettings;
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

export const orderEntryLoginRequest = {
  scopes: ["openid", "profile"],
} as const;

export function getOrderEntryMsalConfig(
  logLevel: LogLevel,
  settings: OrderEntryAuthSettings,
): Configuration {
  if (!settings.clientId?.trim()) {
    throw new Error("Order Entry client ID must be configured");
  }

  return {
    auth: {
      clientId: settings.clientId,
      authority,
      redirectUri:
        typeof window !== "undefined"
          ? `${window.location.origin}/order-entry-auth/callback`
          : "/order-entry-auth/callback",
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

let instancePromise: Promise<IPublicClientApplication> | null = null;

export async function createOrderEntryMsalInstance(): Promise<IPublicClientApplication> {
  if (!instancePromise) {
    instancePromise = import("@azure/msal-browser").then(
      async ({ LogLevel, PublicClientApplication }) => {
        const settings = await loadOrderEntryAuthSettings();
        const instance = new PublicClientApplication(
          getOrderEntryMsalConfig(LogLevel.Warning, settings),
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
