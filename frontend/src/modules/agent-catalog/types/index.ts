export type AgentStatus =
  | "Draft"
  | "Pending Approval"
  | "Approved"
  | "Active"
  | "Deactivated"
  | "Rejected"
  | "Changes Requested"
  | "Archived"
  | "Published"
  | "Pilot"
  | "Production";

/**
 * Status values returned by the Agent Catalog API.
 *
 * Keep backend enum values separate from the UI-facing AgentStatus type.
 */
export type AgentApiStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "ACTIVE"
  | "DEACTIVATED"
  | "INACTIVE"
  | "REJECTED"
  | "CHANGES_REQUESTED"
  | "REQUEST_CHANGES"
  | "ARCHIVED"
  | "PUBLISHED"
  | "PILOT"
  | "PRODUCTION"
  | string;

/**
 * Raw Agent Catalog response returned by the API.
 */
export type AgentCatalogApiEntry = {
  agent_id: string;
  agent_name: string;
  description?: string | null;
  domain?: string | null;
  status?: AgentApiStatus | null;
  review_status?: AgentApiStatus | null;
  created_by?: string | null;
  environment?: string | null;
  owner_team?: string | null;
  updated_at?: string | null;
  published?: boolean | null;

  initials?: string | null;
  owner?: string | null;
  purpose?: string | null;
  owning_team?: string | null;
  business_owner?: string | null;
  primary_users?: string | null;
  capabilities?: string[] | null;
  trigger?: string | null;
  human_approval?: string | null;
  integrations?: string[] | null;
  key_kpi?: string | null;
  execution_mode?: string | null;
  target_lifecycle?: string | null;
  data_handled?: string | null;
  fallback_owner?: string | null;
  approval_gate_active?: boolean | null;
  approval_gate_note?: string | null;
  detailed_description?: string | null;
  version?: string | null;
  example_queries?: string[] | null;
  out_of_scope_queries?: string[] | null;
  mcp_server_endpoint?: string | null;
  mcp_tools?: string[] | null;
  auth_required?: boolean | null;
  auth_type?: string | null;
  hitl_required?: boolean | null;
  approval_comment?: string | null;
  version_of?: string | null;
  previous_version_id?: string | null;
  lineage_id?: string | null;
  activities?: AgentActivityApiEntry[] | null;
};

export type AgentCatalogEntry = {
  id: string;
  initials: string;
  name: string;
  domain: string;
  team: string;
  status: AgentStatus;
  owner?: string;
  purpose?: string;
  owningTeam?: string;
  ownerTeam?: string;
  businessOwner?: string;
  primaryUsers?: string;
  description?: string;
  capabilities?: string[];
  lastUpdated?: string;
  trigger?: string;
  humanApproval?: string;
  integrations?: string[];
  keyKpi?: string;
  executionMode?: string;
  targetLifecycle?: string;
  dataHandled?: string;
  fallbackOwner?: string;
  approvalGateActive?: boolean;
  approvalGateNote?: string;
  detailedDescription?: string;
  version?: string;
  exampleQueries?: string[];
  outOfScopeQueries?: string[];
  mcpServerEndpoint?: string;
  mcpTools?: string[];
  authRequired?: boolean;
  authType?: string;
  hitlRequired?: boolean;
  published?: boolean;
  created_by?: string;
  updated_at?: string;
  approvalComment?: string;
  activities?: AgentActivity[];
  versionOf?: string;
  previousVersionId?: string;
  lineageId?: string;
};

export type AgentActivity = {
  label: string;
  date?: string;
  status: "complete" | "current" | "upcoming";
};

export type AgentActivityApiEntry = {
  label: string;
  date?: string | null;
  status?: "complete" | "current" | "upcoming" | string | null;
};

export type AgentCatalogFilter =
  | "All"
  | "My Agents"
  | "Pending Approval"
  | "Approved"
  | "Active"
  | "Deactivated"
  | "Rejected"
  | "Changes Requested"
  | "Draft"
  | "Pending Review"
  | "Published";

export function normalizeRawAgentStatus(value?: string | null): string {
  return (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function normalizeAgentStatus(
  status?: string | null,
  reviewStatus?: string | null,
  published?: boolean | null
): AgentStatus {
  const normalizedStatus = normalizeRawAgentStatus(status);
  const normalizedReviewStatus = normalizeRawAgentStatus(reviewStatus);

  switch (normalizedReviewStatus) {
    case "PENDING_REVIEW":
    case "PENDING_APPROVAL":
      return "Pending Approval";
    case "CHANGES_REQUESTED":
    case "REQUEST_CHANGES":
      return "Changes Requested";
    case "REJECTED":
      return "Rejected";
    case "APPROVED":
      return "Approved";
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

  if (published) {
    return "Published";
  }

  console.warn("Unknown Agent Catalog status received", {
    status,
    reviewStatus,
    published,
  });

  return "Draft";
}

export function createAgentInitials(name: string): string {
  const normalizedName = name.trim();
  if (!normalizedName) return "NA";

  const words = normalizedName.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();

  return words
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
}

export function mapAgentActivityFromApi(
  activity: AgentActivityApiEntry
): AgentActivity {
  const supportedStatuses: AgentActivity["status"][] = [
    "complete",
    "current",
    "upcoming",
  ];

  const status = supportedStatuses.includes(
    activity.status as AgentActivity["status"]
  )
    ? (activity.status as AgentActivity["status"])
    : "upcoming";

  return {
    label: activity.label,
    date: activity.date ?? undefined,
    status,
  };
}

export function mapAgentFromApi(
  apiAgent: AgentCatalogApiEntry
): AgentCatalogEntry {
  const id = apiAgent.agent_id?.trim() ?? "";
  const name = apiAgent.agent_name?.trim() || "Unnamed agent";
  const team = apiAgent.owner_team?.trim() || "Not recorded";

  if (!id) {
    console.warn("Agent Catalog record does not contain agent_id", apiAgent);
  }

  return {
    id,
    initials: apiAgent.initials?.trim() || createAgentInitials(name),
    name,
    domain: apiAgent.domain?.trim() || "Not recorded",
    team,
    status: normalizeAgentStatus(
      apiAgent.status,
      apiAgent.review_status,
      apiAgent.published
    ),
    owner: apiAgent.owner?.trim() || apiAgent.owner_team?.trim() || undefined,
    purpose: apiAgent.purpose?.trim() || undefined,
    owningTeam:
      apiAgent.owning_team?.trim() || apiAgent.owner_team?.trim() || undefined,
    ownerTeam: apiAgent.owner_team?.trim() || undefined,
    businessOwner: apiAgent.business_owner?.trim() || undefined,
    primaryUsers: apiAgent.primary_users?.trim() || undefined,
    description: apiAgent.description?.trim() || undefined,
    capabilities: apiAgent.capabilities ?? undefined,
    lastUpdated: apiAgent.updated_at ?? undefined,
    trigger: apiAgent.trigger?.trim() || undefined,
    humanApproval: apiAgent.human_approval?.trim() || undefined,
    integrations: apiAgent.integrations ?? undefined,
    keyKpi: apiAgent.key_kpi?.trim() || undefined,
    executionMode: apiAgent.execution_mode?.trim() || undefined,
    targetLifecycle: apiAgent.target_lifecycle?.trim() || undefined,
    dataHandled: apiAgent.data_handled?.trim() || undefined,
    fallbackOwner: apiAgent.fallback_owner?.trim() || undefined,
    approvalGateActive: apiAgent.approval_gate_active ?? undefined,
    approvalGateNote: apiAgent.approval_gate_note?.trim() || undefined,
    detailedDescription: apiAgent.detailed_description?.trim() || undefined,
    version: apiAgent.version?.trim() || undefined,
    exampleQueries: apiAgent.example_queries ?? undefined,
    outOfScopeQueries: apiAgent.out_of_scope_queries ?? undefined,
    mcpServerEndpoint: apiAgent.mcp_server_endpoint?.trim() || undefined,
    mcpTools: apiAgent.mcp_tools ?? undefined,
    authRequired: apiAgent.auth_required ?? undefined,
    authType: apiAgent.auth_type?.trim() || undefined,
    hitlRequired: apiAgent.hitl_required ?? undefined,
    published: Boolean(apiAgent.published),
    created_by: apiAgent.created_by?.trim() || undefined,
    updated_at: apiAgent.updated_at ?? undefined,
    approvalComment: apiAgent.approval_comment?.trim() || undefined,
    activities:
      apiAgent.activities?.map(mapAgentActivityFromApi) ?? undefined,
    versionOf: apiAgent.version_of?.trim() || undefined,
    previousVersionId: apiAgent.previous_version_id?.trim() || undefined,
    lineageId: apiAgent.lineage_id?.trim() || undefined,
  };
}

export function mapAgentsFromApi(
  apiAgents: AgentCatalogApiEntry[] | null | undefined
): AgentCatalogEntry[] {
  if (!Array.isArray(apiAgents)) return [];

  return apiAgents
    .map(mapAgentFromApi)
    .filter((agent) => Boolean(agent.id));
}

export function normalizeAgentActionStatus(
  status?: string | null,
  reviewStatus?: string | null,
  published?: boolean | null
): AgentStatus {
  return normalizeAgentStatus(status, reviewStatus, published);
}
