// Server-only OAuth2 client-credentials token fetcher for the external DEMARC/Inventory
// APIs — ported from the Angular app's TokenService. Must never run in the browser.

import { getKeyVaultSecret } from "./keyvault";

type ServiceType = "demarc" | "inventory";

type CachedToken = { accessToken: string; expiresAt: number };

const tokenCache: Partial<Record<ServiceType, CachedToken>> = {};

// Real Key Vault secret names, from the Angular app's scripts/test-kv.js.
const KEY_VAULT_SECRET_NAMES: Record<ServiceType, string> = {
  demarc: "DEMARCSECRET",
  inventory: "INVENTORYSECRET",
};

function getOAuthEnv(service: ServiceType) {
  const prefix = service === "demarc" ? "DEMARC" : "INVENTORY";
  return {
    tokenUrl: process.env[`${prefix}_OAUTH_TOKEN_URL`],
    clientId: process.env[`${prefix}_CLIENT_ID`],
    clientSecret: process.env[`${prefix}_CLIENT_SECRET`],
    scope: process.env[`${prefix}_OAUTH_SCOPE`] ?? "",
    apiBaseUrl: process.env[`${prefix}_API_BASE_URL`],
  };
}

// Prefers the env var when explicitly set; otherwise fetches from Key Vault on first use
// (e.g. when a user switches into the Inventory module) and caches it in-memory.
async function resolveClientSecret(service: ServiceType): Promise<string | undefined> {
  const { clientSecret } = getOAuthEnv(service);
  if (clientSecret && !clientSecret.startsWith("<set-")) {
    return clientSecret;
  }
  return getKeyVaultSecret(KEY_VAULT_SECRET_NAMES[service]);
}

export function getApiBaseUrl(service: ServiceType): string {
  const { apiBaseUrl } = getOAuthEnv(service);
  if (!apiBaseUrl) {
    throw new Error(`${service.toUpperCase()}_API_BASE_URL is not configured`);
  }
  return apiBaseUrl;
}

export async function getServiceToken(service: ServiceType): Promise<string> {
  const cached = tokenCache[service];
  if (cached && cached.expiresAt > Date.now() + 5000) {
    return cached.accessToken;
  }

  const { tokenUrl, clientId, scope } = getOAuthEnv(service);
  const prefix = service === "demarc" ? "DEMARC" : "INVENTORY";
  if (!tokenUrl || !clientId) {
    throw new Error(`${prefix}_OAUTH_TOKEN_URL or ${prefix}_CLIENT_ID is not configured`);
  }

  const clientSecret = await resolveClientSecret(service);
  if (!clientSecret) {
    // Base URL, token URL, and client ID are public values already checked into config;
    // only the client secret is confidential — it comes from Azure Key Vault (DEMARCSECRET / INVENTORYSECRET).
    throw new Error(`${prefix}_CLIENT_SECRET is not configured. Ask ops for the Key Vault secret value.`);
  }

  const body = new URLSearchParams();
  body.set("grant_type", "client_credentials");
  if (scope) body.set("scope", scope);

  const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${authHeader}`,
    },
    body: body.toString(),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Failed to obtain ${service} token: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as { access_token: string; expires_in?: number };
  tokenCache[service] = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 300) * 1000,
  };
  return data.access_token;
}
