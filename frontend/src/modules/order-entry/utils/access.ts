import type { OrderEntryAuthSettings } from "./serverAuthConfig";

export const ORDER_ENTRY_MYACCESS_URL =
  "https://myaccess.microsoft.com/@centurylink.onmicrosoft.com#/access-packages";

export function hasOrderEntryAccess(
  roles: string[],
  groups: string[],
  settings: OrderEntryAuthSettings,
  tokenAudience?: string,
): boolean {
  if (!settings.clientId || tokenAudience?.toLowerCase() !== settings.clientId.toLowerCase()) return false;

  // Match Network Planning: only explicit roles in this application's token qualify.
  if (roles.some((role) => ["user", "admin"].includes(role.trim().toLowerCase()))) {
    return true;
  }

  const normalizedClaims = new Set(
    [...roles, ...groups].flatMap((claim) => {
      const normalizedClaim = claim.trim().toLowerCase();
      const lastSegment = normalizedClaim.split(/[/:]/).pop() ?? normalizedClaim;
      return [normalizedClaim, lastSegment];
    }),
  );
  const allowedClaims = new Set(settings.accessClaims.map((claim) => claim.trim().toLowerCase()));
  return [...allowedClaims].some((claim) => normalizedClaims.has(claim));
}
