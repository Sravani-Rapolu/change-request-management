/**
 * Role-based authorization utilities
 * Provides functions for checking user roles and permissions
 */

export const ROLE_CONSTANTS = {
  ORDER_ENTRY: "OrderEntryRag",
  ADMIN: "admin",
  USER: "user",
} as const;

/**
 * Normalizes a role string for comparison
 * @param role - The role string to normalize
 * @returns Normalized role string (lowercase, trimmed)
 */
export function normalizeRole(role: string): string {
  return role.trim().toLowerCase();
}

/**
 * Checks if a user has a specific role or permission
 * @param roles - Array of user roles
 * @param groups - Array of user groups (optional)
 * @param appRole - Application-level role (optional)
 * @param requiredRole - The role to check for
 * @returns True if user has the required role
 */
export function hasRole(
  roles: string[] = [],
  groups: string[] = [],
  appRole: string = "",
  requiredRole: string
): boolean {
  // Admin and user app roles have access to everything
  const normalizedAppRole = normalizeRole(appRole);
  if (normalizedAppRole === ROLE_CONSTANTS.ADMIN || normalizedAppRole === ROLE_CONSTANTS.USER) {
    return true;
  }

  const normalizedRequired = normalizeRole(requiredRole);
  const allRoles = [...roles, ...groups];

  return allRoles.some((claim) => {
    const normalized = normalizeRole(claim);
    return (
      normalized === normalizedRequired ||
      normalized.endsWith(`-${normalizedRequired}`) ||
      normalized.endsWith(`.${normalizedRequired}`)
    );
  });
}

/**
 * Checks if a user has Order Entry RAG role
 * @param roles - Array of user roles
 * @param groups - Array of user groups (optional)
 * @param appRole - Application-level role (optional)
 * @returns True if user has OrderEntryRag role
 */
export function hasOrderEntryRole(
  roles: string[] = [],
  groups: string[] = [],
  appRole: string = ""
): boolean {
  return hasRole(roles, groups, appRole, ROLE_CONSTANTS.ORDER_ENTRY);
}

/**
 * Checks if a user has admin role
 * @param appRole - Application-level role
 * @returns True if user is admin
 */
export function isAdmin(appRole: string = ""): boolean {
  return normalizeRole(appRole) === ROLE_CONSTANTS.ADMIN;
}

/**
 * Gets authorization status message for denied access
 * @param roleName - The name of the required role
 * @returns Human-readable message about required role
 */
export function getAccessDeniedMessage(roleName: string): string {
  return `Your account does not have access to this feature. To gain access, request the following role in MyAccess: ${roleName}`;
}

/**
 * Auth account type interface
 */
export interface AuthAccount {
  displayName?: string;
  email?: string;
  roles?: string[];
  groups?: string[];
  appRole?: string;
}

/**
 * Validates that an auth account has required fields for role checking
 * @param account - The auth account to validate
 * @returns True if account has required role information
 */
export function isAuthAccountValid(account?: AuthAccount | null): boolean {
  if (!account) return false;
  return Array.isArray(account.roles) || Array.isArray(account.groups) || !!account.appRole;
}
