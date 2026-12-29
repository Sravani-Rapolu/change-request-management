import type {
  AgentActivity,
  AgentCatalogEntry,
  AgentStatus,
} from "@/modules/agent-catalog/types";
import httpClient from "@disconnect/utils/httpClient";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ?? "";

const AGENT_CATALOG_URL = `${API_BASE_URL}/agent-catalog`;

export type AgentHistoryEntry = {
  timestamp?: string;
  action?: string;
  from_status?: string | null;
  to_status?: string | null;
  updated_by?: string;
  created_by?: string;
  comment?: string;
};

type AgentHistoryApiEntry = {
  timestamp?: string | null;
  action?: string | null;
  from_status?: string | null;
  to_status?: string | null;
  updated_by?: string | null;
  created_by?: string | null;
  comment?: string | null;
};

type AgentHistoryApiResponse =
  | AgentHistoryApiEntry[]
  | {
    history?: AgentHistoryApiEntry[] | null;
    items?: AgentHistoryApiEntry[] | null;
  };

type AgentCatalogApiEntry = {
  agent_id?: string | null;
  id?: string | null;
  agent_name?: string | null;
  description?: string | null;
  detailed_description?: string | null;
  domain?: string | null;
  version?: string | null;
  purpose?: string | null;
  owner_team?: string | null;
  owning_team?: string | null;
  owningTeam?: string | null;
  business_owner?: string | null;
  businessOwner?: string | null;
  primary_users?: string | null;
  primaryUsers?: string | null;
  key_kpi_or_expected_benefit?: string | null;
  keyKpiOrExpectedBenefit?: string | null;
  execution_mode?: string | null;
  executionMode?: string | null;
  target_lifecycle?: string | null;
  targetLifecycle?: string | null;
  data_handled?: string | null;
  dataHandled?: string | null;
  fallback_owner?: string | null;
  fallbackOwner?: string | null;
  status?: string | null;
  review_status?: string | null;
  capabilities?: string[] | null;
  example_queries?: string[] | null;
  out_of_scope_queries?: string[] | null;
  mcp_server_endpoint?: string | null;
  mcp_tools?: string[] | null;
  auth_required?: boolean | null;
  auth_type?: string | null;
  hitl_required?: boolean | null;
  published?: boolean | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
  last_updated?: string | null;
  approval_comment?: string | null;
  version_of?: string | null;
  previous_version_id?: string | null;
  lineage_id?: string | null;
  history?: AgentHistoryApiEntry[] | null;
  agent_name_normalized?: string | null;
  _rid?: string;
  _self?: string;
  _etag?: string;
  _attachments?: string;
  _ts?: number;
};

type AgentStatusApiResponse = {
  status?: string | null;
  review_status?: string | null;
  published?: boolean | null;
};

export type AgentBriefDetailUpdatePayload = {
  agent_id: string;
  agentName: string;
  domain: string;
  purpose: string;
  owningTeam: string;
  businessOwner: string;
  primaryUsers: string;
  keyKpiOrExpectedBenefit: string;
  executionMode: string;
  targetLifecycle: string;
  dataHandled: string;
  fallbackOwner: string;
  description: string;
  detailed_description: string;
  status: string;
  version: string;
  owner_team: string;
  capabilities: string[];
  example_queries: string[];
  out_of_scope_queries: string[];
  mcp_server_endpoint: string;
  mcp_tools: string[];
  auth_required: boolean;
  auth_type: string;
  hitl_required: boolean;
  published: boolean;
  last_updated: string;
  created_by?: string;
  updated_by?: string;
};

type AuditPayload = {
  created_by?: string;
  updated_by?: string;
};

function firstDefined<T>(
  ...values: Array<T | null | undefined>
): T | undefined {
  return values.find(
    (value): value is T => value !== undefined && value !== null
  );
}

function firstNonEmptyString(
  ...values: Array<string | null | undefined>
): string | undefined {
  const value = values.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0
  );
  return value?.trim();
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "NA";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
}

function normalizeRawStatus(value?: string | null): string {
  return (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

function toAgentStatus(
  status?: string | null,
  reviewStatus?: string | null,
  published?: boolean | null
): AgentStatus {
  const normalizedStatus = normalizeRawStatus(status);
  const normalizedReviewStatus = normalizeRawStatus(reviewStatus);

  switch (normalizedReviewStatus) {
    case "PENDING_REVIEW":
    case "PENDING_APPROVAL":
      return "Pending Approval";
    case "APPROVED":
      return "Approved";
    case "REJECTED":
      return "Rejected";
    case "CHANGES_REQUESTED":
    case "REQUEST_CHANGES":
      return "Changes Requested";
    case "DEACTIVATED":
    case "INACTIVE":
      return "Deactivated";
  }

  switch (normalizedStatus) {
    case "DRAFT":
      return "Draft";
    case "PENDING_REVIEW":
    case "PENDING_APPROVAL":
      return "Pending Approval";
    case "APPROVED":
      return "Approved";
    case "ACTIVE":
      return "Active";
    case "DEACTIVATED":
    case "INACTIVE":
      return "Deactivated";
    case "REJECTED":
      return "Rejected";
    case "CHANGES_REQUESTED":
    case "REQUEST_CHANGES":
      return "Changes Requested";
    case "ARCHIVED":
      return "Archived";
    case "PUBLISHED":
      return "Published";
    case "PILOT":
      return "Pilot";
    case "PRODUCTION":
      return "Production";
  }

  if (published) return "Published";

  console.warn("Unknown Agent Catalog status", {
    status,
    reviewStatus,
    published,
  });
  return "Draft";
}

function toApiStatus(status: AgentStatus): string {
  const statusMap: Record<AgentStatus, string> = {
    Draft: "DRAFT",
    "Pending Approval": "PENDING_REVIEW",
    Approved: "APPROVED",
    Active: "ACTIVE",
    Deactivated: "DEACTIVATED",
    Rejected: "REJECTED",
    "Changes Requested": "CHANGES_REQUESTED",
    Archived: "ARCHIVED",
    Published: "PUBLISHED",
    Pilot: "PILOT",
    Production: "PRODUCTION",
  };
  return statusMap[status];
}

function getActivityLabel(history: AgentHistoryApiEntry): string {
  const action = normalizeRawStatus(history.action);
  const labels: Record<string, string> = {
    CREATED: "Created",
    UPDATED: "Updated",
    SUBMITTED: "Submitted for review",
    SUBMIT: "Submitted for review",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    CHANGES_REQUESTED: "Changes requested",
    REQUEST_CHANGES: "Changes requested",
    PUBLISHED: "Published",
    WITHDRAWN: "Withdrawn",
    RESTORED: "Restored",
    ARCHIVED: "Archived",
    CLONED: "Cloned",
  };

  if (labels[action]) return labels[action];
  if (history.to_status) return `Status changed to ${history.to_status}`;
  return history.action?.trim() || "Updated";
}

function mapHistoryToActivities(
  history?: AgentHistoryApiEntry[] | null
): AgentActivity[] | undefined {
  if (!history?.length) return undefined;

  return history.map((item, index) => ({
    label: getActivityLabel(item),
    date: item.timestamp ?? undefined,
    status: index === history.length - 1 ? "current" : "complete",
  }));
}

function mapHistoryEntry(item: AgentHistoryApiEntry): AgentHistoryEntry {
  return {
    timestamp: item.timestamp ?? undefined,
    action: item.action ?? undefined,
    from_status: item.from_status ?? undefined,
    to_status: item.to_status ?? undefined,
    updated_by: item.updated_by ?? undefined,
    created_by: item.created_by ?? undefined,
    comment: item.comment ?? undefined,
  };
}

export function mapAgentFromApi(
  data: AgentCatalogApiEntry
): AgentCatalogEntry {
  const id = firstNonEmptyString(data.agent_id, data.id) ?? "";
  const name = firstNonEmptyString(data.agent_name) ?? "Unnamed agent";
  const ownerTeam =
    firstNonEmptyString(data.owner_team, data.owning_team, data.owningTeam) ??
    "Unassigned";
  const owningTeam =
    firstNonEmptyString(data.owning_team, data.owningTeam, data.owner_team) ??
    ownerTeam;
  const businessOwner = firstNonEmptyString(
    data.business_owner,
    data.businessOwner
  );
  const updatedAt = firstNonEmptyString(data.updated_at, data.last_updated);

  return {
    id,
    initials: getInitials(name),
    name,
    domain: firstNonEmptyString(data.domain) ?? "Not recorded",
    team: ownerTeam,
    status: toAgentStatus(data.status, data.review_status, data.published),
    owner: businessOwner ?? ownerTeam,
    ownerTeam,
    owningTeam,
    businessOwner,
    purpose: firstNonEmptyString(data.purpose),
    primaryUsers: firstNonEmptyString(data.primary_users, data.primaryUsers),
    description: firstNonEmptyString(data.description),
    detailedDescription: firstNonEmptyString(data.detailed_description),
    keyKpi: firstNonEmptyString(
      data.key_kpi_or_expected_benefit,
      data.keyKpiOrExpectedBenefit
    ),
    executionMode: firstNonEmptyString(
      data.execution_mode,
      data.executionMode
    ),
    targetLifecycle: firstNonEmptyString(
      data.target_lifecycle,
      data.targetLifecycle
    ),
    dataHandled: firstNonEmptyString(data.data_handled, data.dataHandled),
    fallbackOwner: firstNonEmptyString(
      data.fallback_owner,
      data.fallbackOwner
    ),
    version: firstNonEmptyString(data.version),
    capabilities: data.capabilities ?? [],
    exampleQueries: data.example_queries ?? [],
    outOfScopeQueries: data.out_of_scope_queries ?? [],
    mcpServerEndpoint: firstNonEmptyString(data.mcp_server_endpoint),
    mcpTools: data.mcp_tools ?? [],
    authRequired: firstDefined(data.auth_required),
    authType: firstNonEmptyString(data.auth_type),
    hitlRequired: firstDefined(data.hitl_required),
    published: Boolean(data.published),
    created_by: firstNonEmptyString(data.created_by),
    updated_at: updatedAt,
    lastUpdated: updatedAt,
    approvalComment: firstNonEmptyString(data.approval_comment),
    versionOf: firstNonEmptyString(data.version_of),
    previousVersionId: firstNonEmptyString(data.previous_version_id),
    lineageId: firstNonEmptyString(data.lineage_id),
    activities: mapHistoryToActivities(data.history),
  };
}

export function mapAgentToUpdatePayload(
  agent: AgentCatalogEntry
): AgentBriefDetailUpdatePayload {
  return {
    agent_id: agent.id,
    agentName: agent.name,
    domain: agent.domain,
    purpose: agent.purpose ?? "",
    owningTeam: agent.owningTeam ?? agent.ownerTeam ?? agent.team ?? "",
    businessOwner: agent.businessOwner ?? agent.owner ?? "",
    primaryUsers: agent.primaryUsers ?? "",
    keyKpiOrExpectedBenefit: agent.keyKpi ?? "",
    executionMode: agent.executionMode ?? "",
    targetLifecycle: agent.targetLifecycle ?? "",
    dataHandled: agent.dataHandled ?? "",
    fallbackOwner: agent.fallbackOwner ?? "",
    description: agent.description ?? "",
    detailed_description: agent.detailedDescription ?? "",
    status: toApiStatus(agent.status),
    version: agent.version ?? "1.0",
    owner_team: agent.ownerTeam ?? agent.owningTeam ?? agent.team ?? "",
    capabilities: agent.capabilities ?? [],
    example_queries: agent.exampleQueries ?? [],
    out_of_scope_queries: agent.outOfScopeQueries ?? [],
    mcp_server_endpoint: agent.mcpServerEndpoint ?? "",
    mcp_tools: agent.mcpTools ?? [],
    auth_required: agent.authRequired ?? false,
    auth_type: agent.authType ?? "",
    hitl_required: agent.hitlRequired ?? false,
    published: agent.published ?? false,
    last_updated:
      agent.lastUpdated ?? agent.updated_at ?? new Date().toISOString(),
    created_by: agent.created_by,
    updated_by: agent.created_by,
  };
}

function normalizeStatusResponse(
  response: AgentStatusApiResponse,
  fallbackStatus: AgentStatus
): { status: AgentStatus } {
  if (
    !response.status &&
    !response.review_status &&
    response.published == null
  ) {
    return { status: fallbackStatus };
  }

  return {
    status: toAgentStatus(
      response.status,
      response.review_status,
      response.published
    ),
  };
}

function createAuditPayload(currentUser?: string): AuditPayload {
  const user = currentUser?.trim();
  return user
    ? {
      created_by: user,
      updated_by: user,
    }
    : {};
}

const agentCatalogService = {
  getAgents: async (): Promise<AgentCatalogEntry[]> => {
    const url = `${AGENT_CATALOG_URL}/get-agent-list`;
    const response = await httpClient.get<AgentCatalogApiEntry[]>(url);
    return response.data.map(mapAgentFromApi);
  },

  getAgentBriefDetail: async (
    agentName: string
  ): Promise<AgentCatalogEntry | undefined> => {
    const url = `${AGENT_CATALOG_URL}/get-agent-brief-detail`;
    const response = await httpClient.get<AgentCatalogApiEntry>(url, {
      params: { agent_name: agentName },
    });
    return response.data ? mapAgentFromApi(response.data) : undefined;
  },

  getAgentHistory: async (agentId: string): Promise<AgentHistoryEntry[]> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(
      agentId
    )}/history`;
    const response = await httpClient.get<AgentHistoryApiResponse>(url);
    const data = response.data;

    const records = Array.isArray(data)
      ? data
      : Array.isArray(data.history)
        ? data.history
        : Array.isArray(data.items)
          ? data.items
          : [];

    return records.map(mapHistoryEntry);
  },

  registerAgent: async (
    payload: AgentBriefDetailUpdatePayload
  ): Promise<void> => {
    const url = `${AGENT_CATALOG_URL}/agents`;
    await httpClient.post(url, {
      ...payload,
      status: "DRAFT",
    });
  },

  updateAgent: async (
    agentId: string,
    payload: AgentBriefDetailUpdatePayload
  ): Promise<void> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(agentId)}`;
    await httpClient.put(url, payload);
  },

  deleteAgent: async (
    agentId: string,
  ): Promise<void> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(agentId)}`;

    await httpClient.delete(url);
  },

  submitAgentForReview: async (
    agentId: string,
    currentUser?: string
  ): Promise<{ status: AgentStatus }> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(
      agentId
    )}/submit`;
    const response = await httpClient.post<AgentStatusApiResponse>(
      url,
      createAuditPayload(currentUser)
    );
    return normalizeStatusResponse(response.data, "Pending Approval");
  },

  approveAgent: async (
    agentId: string,
    currentUser?: string
  ): Promise<{ status: AgentStatus }> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(
      agentId
    )}/approve`;
    const response = await httpClient.post<AgentStatusApiResponse>(
      url,
      createAuditPayload(currentUser)
    );
    return normalizeStatusResponse(response.data, "Approved");
  },

  rejectAgent: async (
    agentId: string,
    comment?: string,
    currentUser?: string
  ): Promise<{ status: AgentStatus }> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(
      agentId
    )}/reject`;
    const response = await httpClient.post<AgentStatusApiResponse>(url, {
      comment,
      ...createAuditPayload(currentUser),
    });
    return normalizeStatusResponse(response.data, "Rejected");
  },

  requestAgentChanges: async (
    agentId: string,
    comment?: string,
    currentUser?: string
  ): Promise<{ status: AgentStatus }> => {
    const url = `${AGENT_CATALOG_URL}/agents/${encodeURIComponent(
      agentId
    )}/request-changes`;
    const response = await httpClient.post<AgentStatusApiResponse>(url, {
      comment,
      ...createAuditPayload(currentUser),
    });
    return normalizeStatusResponse(response.data, "Changes Requested");
  },

  activateAgent: async (
    agentId: string,
    currentUser?: string
  ): Promise<{ status: AgentStatus }> => {
    const url = `${AGENT_CATALOG_URL}/admin/agents/${encodeURIComponent(
      agentId
    )}/activate`;
    const response = await httpClient.post<AgentStatusApiResponse>(
      url,
      createAuditPayload(currentUser)
    );
    return normalizeStatusResponse(response.data, "Active");
  },

  deactivateAgent: async (
    agentId: string,
    currentUser?: string
  ): Promise<{ status: AgentStatus }> => {
    const url = `${AGENT_CATALOG_URL}/admin/agents/${encodeURIComponent(
      agentId
    )}/deactivate`;
    const response = await httpClient.post<AgentStatusApiResponse>(
      url,
      createAuditPayload(currentUser)
    );
    return normalizeStatusResponse(response.data, "Deactivated");
  },
};

export default agentCatalogService;
