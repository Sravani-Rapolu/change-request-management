import type {
  Configuration,
  IPublicClientApplication,
  LogLevel,
} from "@azure/msal-browser";

export const INVENTORY_CLIENT_ID = process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID?.trim() ?? "";
export const INVENTORY_POST_LOGIN_PATH_KEY = "inventory-post-login-path";
export const INVENTORY_MYACCESS_URL =
  "https://myaccess.microsoft.com/@centurylink.onmicrosoft.com#/access-packages";

export function getInventoryAccessGroupNames(
  role: "demarcuser" | "inventoryuser",
  environment = process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV,
): { name: string; alias: string } {
  if (environment !== "nonprod" && environment !== "prod") {
    throw new Error("NEXT_PUBLIC_INVENTORY_ACCESS_ENV must be nonprod or prod.");
  }
  const suffix = role === "demarcuser" ? "DemarcUser" : "InventoryUser";
  return {
    name: `DLHEO-${environment.toUpperCase()}-${suffix}`,
    alias: `azad.dlheo${environment}.${suffix}`,
  };
}

const tenantId = process.env.NEXT_PUBLIC_AZURE_TENANT_ID ?? "";
const authority =
  process.env.NEXT_PUBLIC_AZURE_AUTHORITY ??
  (tenantId
    ? `https://login.microsoftonline.com/${tenantId}`
    : "https://login.microsoftonline.com/common");

export const inventoryLoginRequest = {
  scopes: ["openid", "profile"],
} as const;

export function rememberInventoryPostLoginPath(pathname: string): void {
  if (typeof window === "undefined") return;

  const nextPath = pathname.startsWith("/inventory") || pathname === "/askops" || pathname === "/home"
    ? pathname
    : "/inventory";
  window.sessionStorage.setItem(INVENTORY_POST_LOGIN_PATH_KEY, nextPath);
}

export function consumeInventoryPostLoginPath(fallbackPath: string): string {
  if (typeof window === "undefined") return fallbackPath;

  const storedPath = window.sessionStorage.getItem(INVENTORY_POST_LOGIN_PATH_KEY);
  window.sessionStorage.removeItem(INVENTORY_POST_LOGIN_PATH_KEY);

  return storedPath && (storedPath.startsWith("/inventory") || storedPath === "/askops" || storedPath === "/home")
    ? storedPath
    : fallbackPath;
}

export function getInventoryMsalConfig(logLevel: LogLevel): Configuration {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(INVENTORY_CLIENT_ID)) {
    throw new Error("NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID must be a valid application client ID.");
  }

  return {
    auth: {
      clientId: INVENTORY_CLIENT_ID,
      authority,
      redirectUri:
        typeof window !== "undefined"
          ? `${window.location.origin}/inventory-auth/callback`
          : "/inventory-auth/callback",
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

export async function createInventoryMsalInstance(): Promise<IPublicClientApplication> {
  if (!INVENTORY_CLIENT_ID) {
    throw new Error("NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID is not set.");
  }

  if (!instancePromise) {
    instancePromise = import("@azure/msal-browser").then(
      async ({ LogLevel, PublicClientApplication }) => {
        const instance = new PublicClientApplication(
          getInventoryMsalConfig(LogLevel.Warning),
        );
        await instance.initialize();
        return instance;
      },
    );
  }

  return instancePromise;
}