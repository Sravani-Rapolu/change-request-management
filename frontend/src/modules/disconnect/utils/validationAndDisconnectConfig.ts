const SELECTED_ORDERING_SYSTEM_STORAGE_KEY = "selectedOrderingSystem";

const ORDERING_SYSTEM_WORKFLOW_TYPES: Record<string, string> = {
  green: "green",
  sdp: "green",
  red: "swift",
  blue: "eon",
  orange: "pipeline",
  cpo: "cpo",
};

type KnownNetworkKey = "green";

export interface ValidationDisconnectBehavior {
  key: KnownNetworkKey;
  workflowType: string;
  productLine: string;
  features: {
    retryFeedback: boolean;
    disconnectFeedback: boolean;
  };
}

const DEFAULT_BEHAVIOR: ValidationDisconnectBehavior = {
  key: "green",
  workflowType: "green",
  productLine: "Green QCC",
  features: {
    retryFeedback: true,
    disconnectFeedback: true,
  },
};

const NETWORK_BEHAVIOR_CONFIG: Record<KnownNetworkKey, ValidationDisconnectBehavior> = {
  green: {
    key: "green",
    workflowType: "green",
    productLine: "Green QCC",
    features: {
      retryFeedback: true,
      disconnectFeedback: true,
    },
  },
};

const NETWORK_ALIASES: Record<string, KnownNetworkKey> = {
  green_qcc: "green",
  qcc: "green",
};

export function normalizeNetworkKey(raw: string | null | undefined): string | undefined {
  const normalized = String(raw ?? "").trim().toLowerCase();
  if (!normalized) return undefined;
  return NETWORK_ALIASES[normalized] ?? normalized;
}

export function resolveValidationDisconnectBehavior(raw: string | null | undefined): ValidationDisconnectBehavior {
  const normalized = normalizeNetworkKey(raw);
  if (!normalized) return DEFAULT_BEHAVIOR;

  if (normalized in NETWORK_BEHAVIOR_CONFIG) {
    return NETWORK_BEHAVIOR_CONFIG[normalized as KnownNetworkKey];
  }

  return {
    ...DEFAULT_BEHAVIOR,
    workflowType: normalized,
  };
}

export function getProductLineFromNetwork(raw: string | null | undefined): string {
  return resolveValidationDisconnectBehavior(raw).productLine;
}

export function getWorkflowTypeFromNetwork(raw: string | null | undefined): string | undefined {
  const normalized = normalizeNetworkKey(raw);
  if (!normalized) return undefined;
  return ORDERING_SYSTEM_WORKFLOW_TYPES[normalized] ?? resolveValidationDisconnectBehavior(normalized).workflowType;
}

export function getSelectedOrderingSystemFromSession(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return sessionStorage.getItem(SELECTED_ORDERING_SYSTEM_STORAGE_KEY) ?? undefined;
}

export function isSdpOrderingSystem(raw: string | null | undefined): boolean {
  return raw?.trim().toUpperCase() === "SDP";
}

// Disconnect initiation is still being rolled out — keep it off in prod until it's ready there.
export function isDisconnectInitiationEnvEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_DISCONNECT_INITIATION === "true";
}

export function getSelectedWorkflowTypeFromSession(): string | undefined {
  return getWorkflowTypeFromNetwork(getSelectedOrderingSystemFromSession());
}
