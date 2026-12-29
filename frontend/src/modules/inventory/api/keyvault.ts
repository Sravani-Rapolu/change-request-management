// Server-only Azure Key Vault secret fetcher for the DEMARC/Inventory OAuth client secrets.
// Mirrors the Angular app's scripts/test-kv.js credential chain. Must never run in the browser.

import { ClientSecretCredential, DefaultAzureCredential, type TokenCredential } from "@azure/identity";
import { SecretClient } from "@azure/keyvault-secrets";

let cachedClient: SecretClient | null | undefined;
const secretCache = new Map<string, string>();

function getCredential(): TokenCredential {
  const { AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, AZURE_TENANT_ID } = process.env;
  if (AZURE_CLIENT_ID && AZURE_CLIENT_SECRET && AZURE_TENANT_ID) {
    return new ClientSecretCredential(AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET);
  }
  // Falls back to Managed Identity when hosted in Azure, or Azure CLI/VS Code login locally.
  return new DefaultAzureCredential();
}

function getSecretClient(): SecretClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const vaultUrl = process.env.KEY_VAULT_URL;
  cachedClient = vaultUrl ? new SecretClient(vaultUrl, getCredential()) : null;
  return cachedClient;
}

// Lazily fetches and caches a Key Vault secret for the lifetime of the server process.
export async function getKeyVaultSecret(secretName: string): Promise<string | undefined> {
  if (secretCache.has(secretName)) {
    return secretCache.get(secretName);
  }

  const client = getSecretClient();
  if (!client) return undefined;

  try {
    const secret = await client.getSecret(secretName);
    if (secret.value) {
      secretCache.set(secretName, secret.value);
      return secret.value;
    }
  } catch (error) {
    console.error(`[keyvault] Failed to fetch secret "${secretName}":`, error instanceof Error ? error.message : error);
  }
  return undefined;
}
