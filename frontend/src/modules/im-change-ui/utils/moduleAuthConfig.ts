import type {
  Configuration,
  IPublicClientApplication,
  LogLevel,
} from "@azure/msal-browser";

export const IM_CHANGE_CLIENT_ID = "3380782b-0814-4f5b-ae45-bb946547da94";

const tenantId = process.env.NEXT_PUBLIC_AZURE_TENANT_ID ?? "";
const authority =
  process.env.NEXT_PUBLIC_AZURE_AUTHORITY ??
  `https://login.microsoftonline.com/${tenantId}`;

export const imChangeLoginRequest = {
  scopes: ["openid", "profile"],
} as const;

export function getImChangeCallbackPath(pathname: string): string {
  return pathname === "/im-change-ui/change" ||
    pathname.startsWith("/im-change-ui/change/") ||
    pathname === "/change-auth/callback"
    ? "/change-auth/callback"
    : "/incident-auth/callback";
}

export function getImChangeClientId(pathname: string): string {
  return getImChangeCallbackPath(pathname) === "/change-auth/callback"
    ? process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID?.trim() || IM_CHANGE_CLIENT_ID
    : IM_CHANGE_CLIENT_ID;
}

export function getImChangeMsalConfig(
  logLevel: LogLevel,
  pathname = typeof window !== "undefined" ? window.location.pathname : "",
): Configuration {
  const callbackPath = getImChangeCallbackPath(pathname);

  return {
    auth: {
      clientId: getImChangeClientId(pathname),
      authority,
      redirectUri:
        typeof window !== "undefined"
          ? `${window.location.origin}${callbackPath}`
          : callbackPath,
      postLogoutRedirectUri:
        typeof window !== "undefined" ? window.location.origin : "/",
    },
    cache: { cacheLocation: "sessionStorage" },
    system: {
      loggerOptions: { logLevel, piiLoggingEnabled: false },
    },
  };
}

const instancePromises = new Map<string, Promise<IPublicClientApplication>>();

export async function createImChangeMsalInstance(
  pathname = typeof window !== "undefined" ? window.location.pathname : "",
): Promise<IPublicClientApplication> {
  const clientId = getImChangeClientId(pathname);
  let instancePromise = instancePromises.get(clientId);
  if (!instancePromise) {
    instancePromise = import("@azure/msal-browser").then(
      async ({ LogLevel, PublicClientApplication }) => {
        const instance = new PublicClientApplication(
          getImChangeMsalConfig(LogLevel.Warning, pathname),
        );
        await instance.initialize();
        return instance;
      },
    );
    instancePromises.set(clientId, instancePromise);
  }

  return instancePromise;
}