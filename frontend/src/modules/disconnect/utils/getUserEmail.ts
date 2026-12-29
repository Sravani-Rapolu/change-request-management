import { createMsalInstance } from "./msal-config";

export async function getUserEmail(): Promise<string | null> {
  const msalInstance = await createMsalInstance();
  const account = msalInstance.getActiveAccount() ?? msalInstance.getAllAccounts()[0];
  if (!account) return null;
  if (typeof account.username === 'string') return account.username;
  if (account.idTokenClaims && typeof account.idTokenClaims === 'object' && 'email' in account.idTokenClaims && typeof account.idTokenClaims.email === 'string') {
    return account.idTokenClaims.email;
  }
  return null;
}
