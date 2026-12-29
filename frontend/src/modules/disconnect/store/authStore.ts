"use client";

import { create } from "zustand";

// ---------- Types ----------

export type AppRole = "admin" | "user" | "";

export interface AuthAccount {
  /** Azure AD object ID */
  id: string;
  /** Display name from token claims */
  displayName: string;
  /** UPN / email */
  email: string;
  /** Azure AD roles extracted from id_token claims */
  roles: string[];
  /** Azure AD groups extracted from id_token claims */
  groups?: string[];
  /** Computed app-level role */
  appRole: AppRole;
  /** Permissions derived from appRole */
  permissions: string[];
  /** Initials for avatar */
  avatar: string;
}

export type AuthStatus = "initializing" | "unauthenticated" | "authenticating" | "authenticated";

interface AuthState {
  status: AuthStatus;
  account: AuthAccount | null;
  /** Set during SSO flow to indicate a redirect is in progress */
  redirectInProgress: boolean;

  setStatus: (status: AuthStatus) => void;
  setAccount: (account: AuthAccount | null) => void;
  setRedirectInProgress: (inProgress: boolean) => void;
  logout: () => void;
}

// ---------- Permission map ----------

const ADMIN_PERMISSIONS = [
  "view_orders",
  "create_order",
  "submit_order",
  "validate_design",
  "approve_design",
  "validate_asr",
  "approve_asr",
  "validate_transport",
  "execute_disconnect",
  "validate_ip",
  "execute_ip_disconnect",
  "manage_users",
  "view_analytics",
];

const USER_PERMISSIONS = [
  "view_orders",
  "create_order",
  "submit_order",
];

function resolvePermissions(appRole: AppRole): string[] {
  switch (appRole) {
    case "admin":
      return ADMIN_PERMISSIONS;
    case "user":
      return USER_PERMISSIONS;
    default:
      return [];
  }
}

// ---------- Store ----------

export const useAuthStore = create<AuthState>((set) => ({
  status: "initializing",
  account: null,
  redirectInProgress: false,

  setStatus: (status) => set({ status }),
  setAccount: (account) => set({ account }),
  setRedirectInProgress: (inProgress) => set({ redirectInProgress: inProgress }),
  logout: () => set({ status: "unauthenticated", account: null, redirectInProgress: false }),
}));

// ---------- Helpers ----------

/**
 * Build an AuthAccount from MSAL account object (id_token claims).
 */
export function buildAuthAccount(msalAccount: {
  localAccountId?: string;
  homeAccountId?: string;
  name?: string;
  username?: string;
  idTokenClaims?: Record<string, unknown>;
}): AuthAccount {
  const claims = msalAccount.idTokenClaims ?? {};

  // Extract roles from various claim locations
  let roles: string[] = [];
  if (Array.isArray(claims.roles)) {
    roles = claims.roles as string[];
  } else if (Array.isArray(claims.wids)) {
    roles = claims.wids as string[];
  } else if (claims.extension_roles) {
    roles = Array.isArray(claims.extension_roles)
      ? (claims.extension_roles as string[])
      : [claims.extension_roles as string];
  }
  const groups = Array.isArray(claims.groups)
    ? claims.groups.filter((group): group is string => typeof group === "string")
    : [];
  // Determine app-level role
  let appRole: AppRole = "";
  if (roles.some((r) => r.toLowerCase().includes("admin"))) {
    appRole = "admin";
  } else if (roles.length > 0) {
    appRole = "user";
  } else {
    // Default to user if authenticated but no explicit roles
    appRole = "user";
  }

  const displayName = msalAccount.name ?? "Unknown User";
  const email =
    msalAccount.username ??
    (typeof claims.email === "string" ? claims.email : "") ??
    "";

  const initials = displayName
    .split(" ")
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

  return {
    id: msalAccount.localAccountId ?? msalAccount.homeAccountId ?? "",
    displayName,
    email,
    roles,
    groups,
    appRole,
    permissions: resolvePermissions(appRole),
    avatar: initials,
  };
}
