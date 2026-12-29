import { getOrderEntryMsalConfig, orderEntryLoginRequest } from "../moduleAuthConfig";
import type { OrderEntryAuthSettings } from "../serverAuthConfig";

describe("Order Entry MSAL configuration", () => {
  const settings: OrderEntryAuthSettings = {
    clientId: "39db4188-c641-4650-b5e5-e154a49f2e20",
    environment: "nonprod",
    accessClaims: [],
  };

  it("uses the module client, session storage, and dedicated callback route", () => {
    const config = getOrderEntryMsalConfig(2, settings);

    expect(config.auth.clientId).toBe(settings.clientId);
    expect(config.auth.redirectUri).toBe(
      `${window.location.origin}/order-entry-auth/callback`,
    );
    expect(config.cache?.cacheLocation).toBe("sessionStorage");
    expect(orderEntryLoginRequest.scopes).toEqual(["openid", "profile"]);
  });
});
