import { getOrderEntryAuthSettings } from "../serverAuthConfig";

describe("getOrderEntryAuthSettings", () => {
  it("selects the non-production client and claims for configured origins", () => {
    const settings = getOrderEntryAuthSettings("http://localhost:3001");

    expect(settings).toMatchObject({
      clientId: "39db4188-c641-4650-b5e5-e154a49f2e20",
      environment: "nonprod",
    });
    expect(settings.accessClaims).toContain("azad.dlheononprod.OrderEntryRagAppUser");
  });

  it("selects production config only for the production origin", () => {
    const settings = getOrderEntryAuthSettings(
      "https://capp-mcp-eo-prod-eastus2-04.livelyrock-718ab538.eastus2.azurecontainerapps.io",
    );

    expect(settings).toMatchObject({
      clientId: "f5d5dc4c-ae2d-4b80-98b8-53263618027d",
      environment: "prod",
    });
    expect(settings.accessClaims).toContain("DLHEO-PROD-OrderEntryRagAdmin");
  });

  it("uses production credentials for a local production run", () => {
    const previousLifecycleEvent = process.env.npm_lifecycle_event;
    process.env.npm_lifecycle_event = "start:prod";

    try {
      expect(getOrderEntryAuthSettings("http://localhost:3001").environment).toBe("prod");
    } finally {
      if (previousLifecycleEvent === undefined) delete process.env.npm_lifecycle_event;
      else process.env.npm_lifecycle_event = previousLifecycleEvent;
    }
  });

  it("rejects origins that are not configured", () => {
    expect(() => getOrderEntryAuthSettings("http://localhost:4000")).toThrow(
      "Unconfigured or ambiguous Order Entry origin",
    );
  });
});
