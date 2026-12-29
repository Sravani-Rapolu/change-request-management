import type { Configuration, IPublicClientApplication } from "@azure/msal-browser";
import { getMsalConfig } from "@disconnect/utils/msal-config";

export const ASKOPS_CLIENT_ID = process.env.NEXT_PUBLIC_ASKOPS_CLIENT_ID ?? "";
export const askopsLoginRequest = { scopes: ["openid", "profile"] } as const;

let instancePromise: Promise<IPublicClientApplication> | null = null;

export function getAskOpsMsalConfig(logLevel: number): Configuration {
  const config = getMsalConfig(logLevel);
  const callbackPath = typeof window !== "undefined" &&
    window.location.hostname === "localhost" && window.location.protocol === "http:"
    ? "/home/callback"
    : "/home/auth/callback";
  return {
    ...config,
    auth: {
      ...config.auth,
      clientId: ASKOPS_CLIENT_ID,
      redirectUri: typeof window !== "undefined"
        ? `${window.location.origin}${callbackPath}`
        : callbackPath,
    },
  };
}

export async function createAskOpsMsalInstance(): Promise<IPublicClientApplication> {
  if (!ASKOPS_CLIENT_ID) {
    throw new Error("NEXT_PUBLIC_ASKOPS_CLIENT_ID is not set.");
  }

  if (!instancePromise) {
    instancePromise = import("@azure/msal-browser").then(async ({ LogLevel, PublicClientApplication }) => {
      const instance = new PublicClientApplication(getAskOpsMsalConfig(LogLevel.Warning));
      await instance.initialize();
      return instance;
    });
  }

  return instancePromise;
}