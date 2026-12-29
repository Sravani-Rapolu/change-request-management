import { getChangeManagementGroupNames, hasChangeManagementAccess, hasImChangeAccess } from "../access";
import {
  getImChangeCallbackPath,
  getImChangeMsalConfig,
  IM_CHANGE_CLIENT_ID,
} from "../moduleAuthConfig";

describe("hasImChangeAccess", () => {
  it.each([
    "3e101edd-99aa-4ef8-b636-efd2cd89a14b",
    "8d351afa-9a8a-45e0-9e37-603d5b085e5d",
    "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-ADMIN",
    "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-USER",
    "azad.gcononprod.askops-incident-change-mgmt.AppAdmin",
    "azad.gcononprod.askops-incident-change-mgmt.AppUser",
    "azad.gcoprod.askops-incident-change-mgmt.AppAdmin",
    "azad.gcoprod.askops-incident-change-mgmt.AppUser",
    "62a15816-667a-45d1-97f8-8b604a839897",
    "b17d5e0b-d3bb-443e-b67e-55f75a481063",
  ])("allows the Incident/Change claim %s", (claim) => {
    expect(hasImChangeAccess([claim], [])).toBe(true);
    expect(hasImChangeAccess([], [claim])).toBe(true);
  });

  it("denies unrelated and missing claims", () => {
    expect(hasImChangeAccess([], [])).toBe(false);
    expect(hasImChangeAccess(["Guest", "Contributor"], [])).toBe(false);
    expect(hasImChangeAccess([], ["a5c848ee-5a13-4de3-8b3f-d4ca02be9dfb"])).toBe(false);
  });

  it.each(["AppAdmin", "AppUser", "User", "Admin"])("allows the module app role %s", (role) => {
    expect(hasImChangeAccess([role], [])).toBe(true);
  });
});

describe("Change Management environment access", () => {
  const originalEnvironment = process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV;
  const nonprodClaims = [
    "3e101edd-99aa-4ef8-b636-efd2cd89a14b",
    "8d351afa-9a8a-45e0-9e37-603d5b085e5d",
    "azad.gcononprod.askops-incident-change-mgmt.AppUser",
    "azad.gcononprod.askops-incident-change-mgmt.AppAdmin",
    "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-ADMIN",
    "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-USER",
  ];
  const prodClaims = [
    "62a15816-667a-45d1-97f8-8b604a839897",
    "b17d5e0b-d3bb-443e-b67e-55f75a481063",
    "azad.gcoprod.askops-incident-change-mgmt.AppUser",
    "azad.gcoprod.askops-incident-change-mgmt.AppAdmin",
  ];

  afterEach(() => {
    if (originalEnvironment === undefined) {
      delete process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV;
    } else {
      process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = originalEnvironment;
    }
  });

  it.each([
    "9583cc69-ae18-4cfc-82b6-31320c151a0c",
    "azad.gcoprod.askops-incident-change-mgmt.AppAdmin.approvers",
  ])("does not grant access from the incorrect approvers group %s", (claim) => {
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = "prod";
    expect(hasChangeManagementAccess([], [claim])).toBe(false);
    expect(hasChangeManagementAccess([claim])).toBe(false);
    expect(hasImChangeAccess([], [claim])).toBe(false);
    expect(hasImChangeAccess([claim])).toBe(false);
    expect(getChangeManagementGroupNames()).not.toContain(claim);
  });

  it.each(["nonprod", "prod"])("accepts only %s group claims", (environment) => {
    process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = environment;
    const allowed = environment === "prod" ? prodClaims : nonprodClaims;
    const denied = environment === "prod" ? nonprodClaims : prodClaims;
    for (const claim of allowed) {
      expect(hasChangeManagementAccess([], [claim])).toBe(true);
      expect(hasChangeManagementAccess([` ${claim.toUpperCase()} `])).toBe(true);
    }
    for (const claim of denied) {
      expect(hasChangeManagementAccess([], [claim])).toBe(false);
      expect(hasChangeManagementAccess([claim])).toBe(false);
      expect(hasChangeManagementAccess(["AppUser"], [claim])).toBe(false);
    }
    for (const role of ["Admin", "User", " ADMIN ", " user "]) {
      expect(hasChangeManagementAccess([role])).toBe(true);
      expect(hasChangeManagementAccess([], [role])).toBe(false);
    }
    expect(hasChangeManagementAccess(["AppAdmin", "AppUser", "Guest"])).toBe(false);
    expect(hasChangeManagementAccess([], [])).toBe(false);
    expect(hasChangeManagementAccess([], ["unrelated-group"])).toBe(false);
    expect(getChangeManagementGroupNames()).toHaveLength(2);
    expect(getChangeManagementGroupNames().every((name) =>
      name.startsWith(environment === "prod" ? "azad.gcoprod." : "azad.gcononprod."),
    )).toBe(true);
  });

  it.each([undefined, "", "unknown"])("fails closed for missing or invalid environment %s", (environment) => {
    if (environment === undefined) {
      delete process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV;
    } else {
      process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV = environment;
    }
    expect(hasChangeManagementAccess(["Admin", "User", "AppAdmin"], [...prodClaims, ...nonprodClaims])).toBe(false);
    expect(getChangeManagementGroupNames()).toEqual([]);
  });
});

describe("Incident/Change MSAL configuration", () => {
  it.each([undefined, "3380782b-0814-4f5b-ae45-bb946547da94", "57b5376a-45ce-4d8c-9348-3d3ce8dcba21"])(
    "uses the configured Change client ID (%s) without changing Incident",
    (clientId) => {
      const originalClientId = process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID;
      try {
        if (clientId === undefined) {
          delete process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID;
        } else {
          process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID = clientId;
        }
        for (const pathname of ["/im-change-ui/change", "/change-auth/callback"]) {
          expect(getImChangeMsalConfig(2, pathname).auth.clientId).toBe(clientId ?? IM_CHANGE_CLIENT_ID);
        }
        for (const pathname of ["/im-change-ui/incident", "/incident-auth/callback"]) {
          expect(getImChangeMsalConfig(2, pathname).auth.clientId).toBe(IM_CHANGE_CLIENT_ID);
        }
      } finally {
        if (originalClientId === undefined) {
          delete process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID;
        } else {
          process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_CLIENT_ID = originalClientId;
        }
      }
    },
  );

  it.each([
    ["/im-change-ui/incident", "/incident-auth/callback"],
    ["/incident-auth/callback", "/incident-auth/callback"],
    ["/im-change-ui/change", "/change-auth/callback"],
    ["/change-auth/callback", "/change-auth/callback"],
  ])("uses the module callback for %s", (pathname, callbackPath) => {
    expect(getImChangeCallbackPath(pathname)).toBe(callbackPath);

    const originalPath = window.location.pathname;
    try {
      window.history.replaceState({}, "", pathname);
      const config = getImChangeMsalConfig(2);
      expect(config.auth.clientId).toBe(IM_CHANGE_CLIENT_ID);
      expect(config.auth.redirectUri).toBe(`${window.location.origin}${callbackPath}`);
    } finally {
      window.history.replaceState({}, "", originalPath);
    }
  });
});