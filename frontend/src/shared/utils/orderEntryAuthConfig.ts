export const ORDER_ENTRY_ENV_ROLES = {
  nonprod: {
    environment: "Development/Non-Prod",
    roles: [
      "DLHEO-NONPROD-OrderEntryRagAdmin",
      "azad.dlheononprod.OrderEntryRagAppAdmin",
      "DLHEO-NONPROD-OrderEntryRagUser",
      "azad.dlheononprod.OrderEntryRagAppUser",
    ],
  },
  prod: {
    environment: "Production",
    roles: [
      "DLHEO-PROD-OrderEntryRagAdmin",
      "azad.dlheoprod.OrderEntryRagAppAdmin",
      "DLHEO-PROD-OrderEntryRagUser",
      "azad.dlheoprod.OrderEntryRagAppUser",
    ],
  },
} as const;

export const ORDER_ENTRY_CONFIG = {
  requiredRole: "OrderEntryRag",
  accessGroups: [
    ...ORDER_ENTRY_ENV_ROLES.nonprod.roles,
    ...ORDER_ENTRY_ENV_ROLES.prod.roles,
  ],
  displayName: "Order Entry AI Assistant",
  description:
    "An AI-driven virtual agent that provides instant answers and effortless information retrieval about order management, operations, and related workflows.",
  myAccessConfig: {
    searchHint: "Search for an Order Entry role for your current environment in MyAccess.",
  },
} as const;

export function getOrderEntryRoleDisplay(): string {
  return ORDER_ENTRY_CONFIG.accessGroups.join(", ");
}

export function getAllOrderEntryEnvironmentRoles(): Array<{
  readonly environment: string;
  readonly roles: readonly string[];
}> {
  return [ORDER_ENTRY_ENV_ROLES.nonprod, ORDER_ENTRY_ENV_ROLES.prod];
}

export function isOrderEntryAssignmentError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return (
    message.includes("AADSTS50105") ||
    message.includes("ORDERRAG-PROD") ||
    message.includes("ORDERRAG-DEV") ||
    message.includes("OrderEntryRag")
  );
}

export function getOrderEntryAccessGroups(): string[] {
  return [...ORDER_ENTRY_CONFIG.accessGroups];
}

export function isOrderEntryAccessGroup(groupName: string): boolean {
  return ORDER_ENTRY_CONFIG.accessGroups.some(
    (group) => group.toLowerCase() === groupName.trim().toLowerCase(),
  );
}

export const ORDER_ENTRY_ENV_CONFIG = {
  development: {
    accessGroups: [...ORDER_ENTRY_ENV_ROLES.nonprod.roles],
  },
  staging: {
    accessGroups: [...ORDER_ENTRY_ENV_ROLES.nonprod.roles],
  },
  production: {
    accessGroups: [...ORDER_ENTRY_ENV_ROLES.prod.roles],
  },
} as const;

export function getOrderEntryConfigForEnv(
  env: keyof typeof ORDER_ENTRY_ENV_CONFIG,
) {
  return ORDER_ENTRY_ENV_CONFIG[env];
}
