export const MYACCESS_URL =
  "https://myaccess.microsoft.com/@centurylink.onmicrosoft.com#/access-packages";

export const IM_CHANGE_GROUP_NAMES = [
  "azad.gcononprod.askops-incident-change-mgmt.AppUser",
  "azad.gcononprod.askops-incident-change-mgmt.AppAdmin",
  "azad.gcoprod.askops-incident-change-mgmt.AppUser",
  "azad.gcoprod.askops-incident-change-mgmt.AppAdmin",
] as const;

const ALLOWED_CLAIMS = new Set([
  "3e101edd-99aa-4ef8-b636-efd2cd89a14b",
  "8d351afa-9a8a-45e0-9e37-603d5b085e5d",
  "b17d5e0b-d3bb-443e-b67e-55f75a481063",
  "62a15816-667a-45d1-97f8-8b604a839897",
  "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-ADMIN",
  "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-USER",
  ...IM_CHANGE_GROUP_NAMES,
].map((claim) => claim.toLowerCase()));

export function hasImChangeAccess(roles: string[], groups: string[] = []): boolean {
  return roles.some((role) =>
    ["appadmin", "appuser", "admin", "user"].includes(role.trim().toLowerCase()),
  ) ||
    [...roles, ...groups].some(
    (claim) => ALLOWED_CLAIMS.has(claim.trim().toLowerCase()),
  );
}

const CHANGE_MANAGEMENT_ACCESS = {
  nonprod: {
    groupNames: IM_CHANGE_GROUP_NAMES.slice(0, 2),
    allowedClaims: new Set([
      "3e101edd-99aa-4ef8-b636-efd2cd89a14b",
      "8d351afa-9a8a-45e0-9e37-603d5b085e5d",
      "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-ADMIN",
      "GCO-NONPROD-ASKOPS-INCIDENT-CHANGE-MGMT-USER",
      ...IM_CHANGE_GROUP_NAMES.slice(0, 2),
    ].map((claim) => claim.toLowerCase())),
  },
  prod: {
    groupNames: IM_CHANGE_GROUP_NAMES.slice(2),
    allowedClaims: new Set([
      "62a15816-667a-45d1-97f8-8b604a839897",
      "b17d5e0b-d3bb-443e-b67e-55f75a481063",
      ...IM_CHANGE_GROUP_NAMES.slice(2),
    ].map((claim) => claim.toLowerCase())),
  },
};

function getChangeManagementAccessConfig() {
  const environment = process.env.NEXT_PUBLIC_CHANGE_MANAGEMENT_ENV?.trim().toLowerCase();
  return environment === "prod" || environment === "nonprod"
    ? CHANGE_MANAGEMENT_ACCESS[environment]
    : undefined;
}

export function getChangeManagementGroupNames(): readonly string[] {
  return getChangeManagementAccessConfig()?.groupNames ?? [];
}

export function hasChangeManagementAccess(roles: string[], groups: string[] = []): boolean {
  const config = getChangeManagementAccessConfig();
  return config !== undefined && (
    roles.some((role) => ["admin", "user"].includes(role.trim().toLowerCase())) ||
    [...roles, ...groups].some(
      (claim) => config.allowedClaims.has(claim.trim().toLowerCase()),
    )
  );
}