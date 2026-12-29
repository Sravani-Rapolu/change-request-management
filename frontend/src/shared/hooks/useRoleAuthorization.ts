/**
 * React hook for role-based access control
 * Provides real-time authorization status and access control for components
 */

"use client";

import { useCallback, useMemo } from "react";
import { useAuthStore } from "@disconnect/store/authStore";
import {
  hasOrderEntryRole,
  hasRole,
  isAdmin,
  ROLE_CONSTANTS,
  type AuthAccount,
} from "../utils/roleAuthUtils";

/**
 * Authorization status type
 */
export type AuthorizationStatus = "checking" | "authorized" | "denied";

/**
 * Hook for checking if user has a specific role
 * @param requiredRole - The role to check for
 * @returns Object with authorization status and helper functions
 */
export function useRoleAuthorization(requiredRole?: string) {
  const authAccount = useAuthStore((s) => s.account);

  const status = useMemo<AuthorizationStatus>(() => {
    if (!authAccount) {
      return "checking";
    }

    if (!requiredRole) {
      return "authorized";
    }

    const hasRequiredRole = hasRole(
      authAccount?.roles ?? [],
      authAccount?.groups ?? [],
      authAccount?.appRole ?? "",
      requiredRole
    );

    return hasRequiredRole ? "authorized" : "denied";
  }, [authAccount, requiredRole]);

  const isAuthorized = status === "authorized";
  const isDenied = status === "denied";
  const isChecking = status === "checking";

  return {
    status,
    isAuthorized,
    isDenied,
    isChecking,
    account: authAccount,
  };
}

/**
 * Hook specifically for Order Entry authorization
 * @returns Object with Order Entry authorization status
 */
export function useOrderEntryAuthorization() {
  const authAccount = useAuthStore((s) => s.account);

  const status = useMemo<AuthorizationStatus>(() => {
    if (!authAccount) {
      return "checking";
    }

    const hasOrderEntry = hasOrderEntryRole(
      authAccount?.roles ?? [],
      authAccount?.groups ?? [],
      authAccount?.appRole ?? ""
    );

    return hasOrderEntry ? "authorized" : "denied";
  }, [authAccount]);

  const isAuthorized = status === "authorized";
  const isDenied = status === "denied";
  const isChecking = status === "checking";

  return {
    status,
    isAuthorized,
    isDenied,
    isChecking,
    requiredRole: ROLE_CONSTANTS.ORDER_ENTRY,
    account: authAccount,
  };
}

/**
 * Hook for checking admin status
 * @returns Object with admin status
 */
export function useAdminAuthorization() {
  const authAccount = useAuthStore((s) => s.account);

  const isAdmin_ = useMemo(() => {
    return isAdmin(authAccount?.appRole ?? "");
  }, [authAccount?.appRole]);

  return {
    isAdmin: isAdmin_,
    account: authAccount,
  };
}

/**
 * Hook for multiple role checking
 * @param requiredRoles - Array of roles to check
 * @param requireAll - If true, user must have all roles; if false, user needs at least one
 * @returns Object with authorization status
 */
export function useMultiRoleAuthorization(
  requiredRoles: string[] = [],
  requireAll: boolean = false
) {
  const authAccount = useAuthStore((s) => s.account);

  const status = useMemo<AuthorizationStatus>(() => {
    if (!authAccount || requiredRoles.length === 0) {
      return "checking";
    }

    const roleChecks = requiredRoles.map((role) =>
      hasRole(
        authAccount?.roles ?? [],
        authAccount?.groups ?? [],
        authAccount?.appRole ?? "",
        role
      )
    );

    const isAuthorized = requireAll
      ? roleChecks.every((check) => check)
      : roleChecks.some((check) => check);

    return isAuthorized ? "authorized" : "denied";
  }, [authAccount, requiredRoles, requireAll]);

  const isAuthorized = status === "authorized";
  const isDenied = status === "denied";
  const isChecking = status === "checking";

  return {
    status,
    isAuthorized,
    isDenied,
    isChecking,
    requiredRoles,
    requireAll,
    account: authAccount,
  };
}
