import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { LogLevel } from "@azure/msal-browser";

describe("Inventory SSO client configuration", () => {
  const originalClientId = process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID;

  afterEach(() => {
    if (originalClientId === undefined) {
      delete process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID;
    } else {
      process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID = originalClientId;
    }
  });

  it.each([
    [".env.development", "c386baca-78dd-4390-bd54-7ef4695e5361"],
    [".env.production", "ce9f9c06-6c16-4603-ac63-e05eeef84aef"],
  ])("uses the SSO client from %s", (filename, clientId) => {
    const values = parse(readFileSync(resolve(process.cwd(), filename)));
    expect(values.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID).toBe(clientId);
    process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID = values.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID;

    jest.isolateModules(() => {
      const { INVENTORY_CLIENT_ID, getInventoryMsalConfig } =
        jest.requireActual<typeof import("../moduleAuthConfig")>("../moduleAuthConfig");
      const config = getInventoryMsalConfig(LogLevel.Warning);
      expect(INVENTORY_CLIENT_ID).toBe(clientId);
      expect(config.auth.clientId).toBe(clientId);
      expect(config.auth.redirectUri).toBe(`${window.location.origin}/inventory-auth/callback`);
      expect(config.cache?.cacheLocation).toBe("sessionStorage");
    });
  });

  it.each([undefined, "", "not-a-client-id"])("rejects missing or invalid client ID %s", (clientId) => {
    if (clientId === undefined) {
      delete process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID;
    } else {
      process.env.NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID = clientId;
    }

    jest.isolateModules(() => {
      const { getInventoryMsalConfig } =
        jest.requireActual<typeof import("../moduleAuthConfig")>("../moduleAuthConfig");
      expect(() => getInventoryMsalConfig(LogLevel.Warning)).toThrow(
        "NEXT_PUBLIC_INVENTORY_SSO_CLIENT_ID must be a valid application client ID.",
      );
    });
  });
});
