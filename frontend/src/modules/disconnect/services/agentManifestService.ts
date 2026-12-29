import httpClient from "@disconnect/utils/httpClient";
import type { AgentManifest, AgentListItem } from "@disconnect/types/agentManifest";

function resolveBase(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL;
  if (!raw) return "/api"; // → internal mock route
  return String(raw).replace(/\/+$/, ""); // strip trailing slash
}

function resolveAgentName(): string {
  const orderingSystem =
    typeof window !== "undefined"
      ? sessionStorage.getItem("selectedOrderingSystem")?.toUpperCase()
      : null;
  if (orderingSystem === "SDP" || orderingSystem === "GREEN") {
    return "GREEN_QCC_ValidationAgent";
  }
  if (orderingSystem === "CPO") {
    return "CPO_QCC_ValidationAgent";
  }
  if (orderingSystem === "SWIFT" || orderingSystem === "RED") {
    return "SWIFT_ValidationAgent";
  }
  return "RED_QCC_ValidationAgent";
}

const BASE = resolveBase();

const agentManifestService = {
  /**
   * Fetch the full agent manifest.
   *
   * Mock  → GET /api/agent/manifest                              (Next.js route → public/mock/agent_manifest.json)
  * Live  → GET {NEXT_PUBLIC_API_URL}/agents/GREEN_QCC_ValidationAgent  (selectedOrderingSystem === SDP)
  *       → GET {NEXT_PUBLIC_API_URL}/agents/CPO_QCC_ValidationAgent    (selectedOrderingSystem === CPO)
  *       → GET {NEXT_PUBLIC_API_URL}/agents/SWIFT_ValidationAgent      (selectedOrderingSystem === SWIFT)
  *       → GET {NEXT_PUBLIC_API_URL}/agents/RED_QCC_ValidationAgent    (other selections)
   */
  getManifest: async (): Promise<AgentManifest> => {
    const url =
      BASE === "/api"
        ? `${BASE}/agent/manifest`
        : `${BASE}/agents/${resolveAgentName()}`;
    const response = await httpClient.get<AgentManifest>(url);
    return response.data;
  },

  /**
   * Fetch the list of all available agents.
   *
   * Mock  → GET /api/agent/list                     (Next.js route → static mock)
   * Live  → GET {NEXT_PUBLIC_API_URL}/agents         (real backend)
   */
  getAgents: async (): Promise<AgentListItem[]> => {
    const url = BASE === "/api" ? `${BASE}/agent/list` : `${BASE}/agents`;
    const response = await httpClient.get<AgentListItem[]>(url);
    return response.data;
  },
};

export default agentManifestService;
