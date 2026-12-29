import { hasOrderEntryAccess } from "../access";
import type { OrderEntryAuthSettings } from "../serverAuthConfig";

const settings: OrderEntryAuthSettings = {
  clientId: "39db4188-c641-4650-b5e5-e154a49f2e20",
  environment: "nonprod",
  accessClaims: [
    "DLHEO-NONPROD-OrderEntryRagAdmin",
    "azad.dlheononprod.OrderEntryRagAppAdmin",
    "DLHEO-NONPROD-OrderEntryRagUser",
    "azad.dlheononprod.OrderEntryRagAppUser",
  ],
};

describe("hasOrderEntryAccess", () => {
  it("allows an exact environment-specific role or group claim for the configured audience", () => {
    expect(
      hasOrderEntryAccess(
        ["DLHEO-NONPROD-OrderEntryRagUser"],
        [],
        settings,
        settings.clientId,
      ),
    ).toBe(true);
    expect(
      hasOrderEntryAccess(
        [],
        ["azad.dlheononprod.OrderEntryRagAppAdmin"],
        settings,
        settings.clientId,
      ),
    ).toBe(true);
  });

  it("matches claims case-insensitively", () => {
    expect(
      hasOrderEntryAccess(
        ["dlheo-nonprod-orderentryraguser"],
        [],
        settings,
        settings.clientId.toUpperCase(),
      ),
    ).toBe(true);
  });

  it.each(["user", "admin", " USER ", "Admin"])(
    "allows the explicit %s app role from an Order Entry-audience token",
    (role) => {
      expect(hasOrderEntryAccess([role], [], settings, settings.clientId)).toBe(true);
    },
  );

  it.each([
    ["no explicit role", [], []],
    ["user group without an app role", [], ["user"]],
    ["admin group without an app role", [], ["admin"]],
    ["unconfigured role", ["OrderEntryRag"], []],
    ["production role in non-prod", ["DLHEO-PROD-OrderEntryRagUser"], []],
  ])("rejects a %s", (_description, roles, groups) => {
    expect(
      hasOrderEntryAccess(roles, groups, settings, settings.clientId),
    ).toBe(false);
  });

  it.each([
    "https://example.test/roles/DLHEO-NONPROD-OrderEntryRagUser",
    "app:azad.dlheononprod.OrderEntryRagAppAdmin",
  ])("matches a namespaced configured claim: %s", (claim) => {
    expect(hasOrderEntryAccess([], [claim], settings, settings.clientId)).toBe(true);
  });

  it.each(["user", "admin"])("rejects explicit %s without the correct audience", (role) => {
    expect(hasOrderEntryAccess([role], [], settings, "another-client")).toBe(false);
    expect(hasOrderEntryAccess([role], [], settings)).toBe(false);
    expect(hasOrderEntryAccess([role], [], { ...settings, clientId: "" }, "")).toBe(false);
  });

  it("rejects a matching claim when the token audience is not Order Entry", () => {
    expect(
      hasOrderEntryAccess(
        ["DLHEO-NONPROD-OrderEntryRagUser"],
        [],
        settings,
        "another-client",
      ),
    ).toBe(false);
  });
});
