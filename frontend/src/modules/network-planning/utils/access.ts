/**
 * Network Planning Module Access Control
 * 
 * Validates user group membership for Network Planning module access.
 * Supports multiple group formats:
 * - Group IDs (Azure AD object IDs)
 * - Full group names (GCO-NONPROD-ASKOPS-NETWORKPLANNING-*)
 * - AAD format (azad.gcononprod.askops-networkplanning.*)
 */


import type { NetworkPlanningAuthSettings } from "./serverAuthConfig";

export const MYACCESS_URL =
  "https://myaccess.microsoft.com/@centurylink.onmicrosoft.com#/access-packages";

/**
 * Check if user has Network Planning access based on roles and groups
 * 
 * @param roles - Array of roles from id_token
 * @param groups - Array of groups from id_token
 * @returns true if user has access, false otherwise
 */
export function hasNetworkPlanningAccess(
  roles: string[],
  groups: string[],
  settings: NetworkPlanningAuthSettings,
  tokenAudience?: string,
): boolean {
  if (tokenAudience !== undefined && tokenAudience !== settings.clientId) return false;

  if (settings.clientId && tokenAudience === settings.clientId && roles.some((role) =>
    ["user", "admin"].includes(role.trim().toLowerCase()),
  )) return true;

  const normalizedClaims = new Set(
    [...roles, ...groups].flatMap((claim) => {
      const normalizedClaim = claim.trim().toLowerCase();
      const lastSegment = normalizedClaim.split(/[/:]/).pop() ?? normalizedClaim;
      return [normalizedClaim, lastSegment];
    }),
  );

  return [
    ...settings.groupIds,
    ...settings.groupNames,
  ].some(
    (claim) => normalizedClaims.has(claim.toLowerCase()),
  );
}
