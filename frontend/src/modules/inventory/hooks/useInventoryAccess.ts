"use client";

import { useMemo } from "react";
import { useInventoryAuthStore } from "@/modules/inventory/store/inventoryAuthStore";
import { getInventoryAccessGroupNames } from "@/modules/inventory/utils/moduleAuthConfig";

// Azure AD role names, mirroring the Angular UserRoleValidationService
// (hasDemarcRole / hasInventoryRole / hasBothRoles).
export const DEMARC_ROLE = "demarcuser";
export const INVENTORY_ROLE = "inventoryuser";

export type InventoryChildNode = "demarc" | "inventory";

export type InventoryAccess = {
  /** False while MSAL is still resolving the account. */
  resolved: boolean;
  hasDemarc: boolean;
  hasInventory: boolean;
  hasBoth: boolean;
  /** No DEMARC and no Inventory entitlement. */
  hasNone: boolean;
  /** First route the user is allowed to land on. */
  defaultRoute: string;
  isRouteAllowed: (pathname: string) => boolean;
};

function hasScopedClaim(roles: string[], groups: string[], role: typeof DEMARC_ROLE | typeof INVENTORY_ROLE): boolean {
  const adminClaim = role.replace("user", "admin");
  if (roles.some((claim) => [role, adminClaim].includes(claim.trim().toLowerCase()))) {
    return true;
  }

  const environment = process.env.NEXT_PUBLIC_INVENTORY_ACCESS_ENV;
  if (environment !== "nonprod" && environment !== "prod") return false;

  const group = getInventoryAccessGroupNames(role, environment);
  const allowedClaims = new Set([group.name, group.alias].map((claim) => claim.toLowerCase()));
  return [...roles, ...groups].some((claim) => {
    const normalizedClaim = claim.trim().toLowerCase();
    const lastSegment = normalizedClaim.split(/[/:]/).pop() ?? normalizedClaim;
    return allowedClaims.has(normalizedClaim) || allowedClaims.has(lastSegment);
  });
}

export function buildInventoryAccess({
  roles,
  groups = [],
  resolved,
}: {
  roles: string[];
  groups?: string[];
  resolved: boolean;
}): InventoryAccess {
  const hasDemarc = hasScopedClaim(roles, groups, DEMARC_ROLE);
  const hasInventory = hasScopedClaim(roles, groups, INVENTORY_ROLE);

  return {
    resolved,
    hasDemarc,
    hasInventory,
    hasBoth: hasDemarc && hasInventory,
    hasNone: !hasDemarc && !hasInventory,
    defaultRoute: hasInventory ? "/inventory/upload" : "/inventory/demarc",
    isRouteAllowed: (pathname: string) => {
      if (pathname.startsWith("/inventory/demarc")) return hasDemarc;
      if (pathname.startsWith("/inventory/upload") || pathname.startsWith("/inventory/catalog")) return hasInventory;
      if (
        pathname.startsWith("/inventory/inventory-training") ||
        pathname.startsWith("/inventory/ai-image-analyzer") ||
        pathname.startsWith("/inventory/kpi-intelligence")
      ) {
        return hasInventory;
      }
      return hasDemarc || hasInventory;
    },
  };
}

export function useInventoryAccess(): InventoryAccess {
  const account = useInventoryAuthStore((s) => s.account);
  const status = useInventoryAuthStore((s) => s.status);

  return useMemo(() => {
    return buildInventoryAccess({
      roles: account?.roles ?? [],
      groups: account?.groups ?? [],
      resolved: status === "authenticated" || status === "unauthenticated",
    });
  }, [account, status]);
}
