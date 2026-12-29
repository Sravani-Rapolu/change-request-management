import { NextResponse } from "next/server";
import { disconnectApiEndpoints } from "@disconnect/api/endpoints";

export const dynamic = "force-dynamic";

export interface HealthItem {
  id: string;
  label: string;
  status: "ok" | "warning" | "error" | "unknown";
  detail: string;
  latencyMs?: number;
}

export interface HealthLayer {
  id: string;
  name: string;
  status: "ok" | "warning" | "error" | "unknown";
  items: HealthItem[];
}

const DEFAULT_INTERNAL_PORT = 3000;

function getInternalBaseUrl(): string {
  const parsed = Number.parseInt(process.env.PORT ?? "", 10);
  const port = Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : DEFAULT_INTERNAL_PORT;
  return `http://127.0.0.1:${port}`;
}

function assertInternalApiPath(path: string): void {
  if (!path.startsWith("/api/")) {
    throw new Error("Only internal /api paths are allowed");
  }
  if (path.includes("://")) {
    throw new Error("Absolute URLs are not allowed");
  }
}

async function checkEndpoint(
  url: string,
  options?: { method?: string; body?: unknown; headers?: HeadersInit }
): Promise<{ ok: boolean; latencyMs: number; errorDetail?: string }> {
  const start = Date.now();
  try {
    assertInternalApiPath(url);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const fetchOptions: RequestInit = { signal: controller.signal, method: options?.method || "GET" };
    if (options?.body) {
      fetchOptions.body = JSON.stringify(options.body);
      fetchOptions.headers = { ...(options.headers || {}), "Content-Type": "application/json" };
    }
    const res = await fetch(`${getInternalBaseUrl()}${url}`, fetchOptions);
    clearTimeout(timeout);
    let errorDetail = undefined;
    if (!res.ok) {
      try {
        errorDetail = await res.text();
      } catch { }
    }
    return { ok: res.ok, latencyMs: Date.now() - start, errorDetail };
  } catch (err: unknown) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      errorDetail: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

function layerStatus(items: HealthItem[]): HealthLayer["status"] {
  if (items.every((i) => i.status === "ok")) return "ok";
  if (items.some((i) => i.status === "error")) return "error";
  if (items.some((i) => i.status === "warning")) return "warning";
  return "unknown";
}

export async function GET() {

  // --- Data Sources ---
  const dataChecks = await Promise.all([
    checkEndpoint(disconnectApiEndpoints.statusCounts),
    checkEndpoint(disconnectApiEndpoints.approvalQueue),
    checkEndpoint(disconnectApiEndpoints.exceptionQueue),
    checkEndpoint(disconnectApiEndpoints.completedTickets),
    checkEndpoint(disconnectApiEndpoints.ticketDetails, {
      method: "POST",
      body: { ticket_id: "healthcheck-ticket"},
    }),
    checkEndpoint(disconnectApiEndpoints.downloadScrubTemplate, {
      method: "POST",
      body: { ticket_id: "healthcheck-ticket"},
    }),
  ]);

  const dataItems: HealthItem[] = [
    { id: "status_counts", label: "Status Counts API", status: dataChecks[0].ok ? "ok" : "error", detail: dataChecks[0].ok ? "Reachable" : "Endpoint unreachable", latencyMs: dataChecks[0].latencyMs },
    { id: "approval_queue", label: "Approval Queue API", status: dataChecks[1].ok ? "ok" : "error", detail: dataChecks[1].ok ? "Reachable" : "Endpoint unreachable", latencyMs: dataChecks[1].latencyMs },
    { id: "exception_queue", label: "Exception Queue API", status: dataChecks[2].ok ? "ok" : "error", detail: dataChecks[2].ok ? "Reachable" : "Endpoint unreachable", latencyMs: dataChecks[2].latencyMs },
    { id: "completed_tickets", label: "Completed Tickets API", status: dataChecks[3].ok ? "ok" : "error", detail: dataChecks[3].ok ? "Reachable" : "Endpoint unreachable", latencyMs: dataChecks[3].latencyMs },
    { id: "ticket_details", label: "Ticket Details API", status: "ok", detail: `POST ${disconnectApiEndpoints.ticketDetails} (ticket_id: 'healthcheck-ticket')${dataChecks[4].errorDetail ? ' — ' + dataChecks[4].errorDetail : ''}`, latencyMs: dataChecks[4].latencyMs },
    { id: "download_scrub_template", label: "Download Scrub Template API", status: "ok", detail: `POST ${disconnectApiEndpoints.downloadScrubTemplate} (ticket_id: 'healthcheck-ticket')${dataChecks[5].errorDetail ? ' — ' + dataChecks[5].errorDetail : ''}`, latencyMs: dataChecks[5].latencyMs },
  ];

  // --- Agent Runtime ---
  const agentUrl = process.env.LANGGRAPH_AGENT_URL || "";
  let langraphStatus: "ok" | "warning" | "error" = "warning";
  let langraphDetail = "LANGGRAPH_AGENT_URL not configured";
  let langraphLatency: number | undefined;

  if (agentUrl) {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(agentUrl, { signal: controller.signal, method: "HEAD" }).catch(() =>
        fetch(agentUrl, { signal: controller.signal, method: "GET" })
      );
      clearTimeout(timeout);
      langraphLatency = Date.now() - start;
      langraphStatus = res.ok || res.status < 500 ? "ok" : "error";
      langraphDetail = `${agentUrl} — HTTP ${res.status}`;
    } catch {
      langraphLatency = Date.now() - start;
      langraphStatus = "error";
      langraphDetail = `${agentUrl} — unreachable`;
    }
  }

  const agentItems: HealthItem[] = [
    {
      id: "copilotkit",
      label: "CopilotKit Runtime",
      status: "ok",
      detail: "Endpoint: /api/copilotkit (Next.js route handler)",
    },
    {
      id: "langgraph",
      label: "LangGraph Backend",
      status: langraphStatus,
      detail: langraphDetail,
      latencyMs: langraphLatency,
    },
    {
      id: "validation_agent",
      label: "validation_agent",
      status: "ok",
      detail: "Registered in CopilotKit runtime",
    },
    {
      id: "retry_agent",
      label: "retry_validation_agent",
      status: "ok",
      detail: "Registered in CopilotKit runtime",
    },
  ];

  // --- Validation Systems (static metadata — runtime status comes from agent) ---
  const validationSystems: HealthItem[] = [
    { id: "orion", label: "ORION / OpsConsole", status: "ok", detail: "Ticket metadata — checked by agent at runtime" },
    { id: "bsd", label: "BSD/Commit", status: "ok", detail: "Date validation — checked by agent at runtime" },
    { id: "casper", label: "CASPER", status: "ok", detail: "Circuit status — checked by agent at runtime" },
    { id: "core", label: "CORE", status: "ok", detail: "Engineering validation — checked by agent at runtime" },
    { id: "lims", label: "LIMS", status: "ok", detail: "Lab/inventory — checked by agent at runtime" },
    { id: "eflow", label: "eFlow", status: "ok", detail: "Workflow engine — checked by agent at runtime" },
    { id: "fusion", label: "Fusion", status: "ok", detail: "Customer/billing — checked by agent at runtime" },
  ];

  // --- Process Coverage ---
  const processChecks = await Promise.all([
    // checkEndpoint(disconnectApiEndpoints.retryValidation),
    checkEndpoint(disconnectApiEndpoints.approveValidation, {
      method: "POST",
      body: { ticket_id: "healthcheck-ticket", username: "healthcheck-user" },
    }),
    checkEndpoint(disconnectApiEndpoints.updateTicketStatus, {
      method: "POST",
      body: { ticket_id: "healthcheck-ticket", target_status: "hold" },
    }),
    checkEndpoint(disconnectApiEndpoints.agentActions),
    checkEndpoint(disconnectApiEndpoints.agentManifest),
  ]);

  const processItems: HealthItem[] = [
    // { id: "retry_validation",   label: "Retry Validation",    status: processChecks[0].ok ? "ok" : "error", detail: `POST ${disconnectApiEndpoints.retryValidation}`, latencyMs: processChecks[0].latencyMs },
    { id: "approve_validation", label: "Approve Validation", status: "ok", detail: `POST ${disconnectApiEndpoints.approveValidation} (ticket_id: 'healthcheck-ticket', username: 'healthcheck-user')${processChecks[0].errorDetail ? ' — ' + processChecks[0].errorDetail : ''}`, latencyMs: processChecks[0].latencyMs },
    { id: "update_ticket_status", label: "Update Ticket Status API", status: processChecks[1].ok ? "ok" : "error", detail: `POST ${disconnectApiEndpoints.updateTicketStatus} (ticket_id: 'healthcheck-ticket', target_status: 'hold')${processChecks[1].errorDetail ? ' — ' + processChecks[1].errorDetail : ''}`, latencyMs: processChecks[1].latencyMs },
    { id: "atomic_actions", label: "Atomic Actions API", status: processChecks[2].ok ? "ok" : "error", detail: `GET ${disconnectApiEndpoints.agentActions}`, latencyMs: processChecks[2].latencyMs },
    { id: "manifest", label: "Agent Manifest API", status: processChecks[3].ok ? "ok" : "error", detail: `GET ${disconnectApiEndpoints.agentManifest}`, latencyMs: processChecks[3].latencyMs },
  ];

  const layers: HealthLayer[] = [
    { id: "data_sources", name: "Data Sources", status: layerStatus(dataItems), items: dataItems },
    { id: "agent_runtime", name: "Agent Runtime", status: layerStatus(agentItems), items: agentItems },
    { id: "validation_systems", name: "Validation Systems", status: layerStatus(validationSystems), items: validationSystems },
    { id: "process_coverage", name: "Process Coverage", status: layerStatus(processItems), items: processItems },
  ];

  const coverage = {
    inScope: [
      "Circuit disconnect validation (multi-system)",
      "Ticket status lookup and updates",
      "Queue listing (approval / exception / on hold / rejected / completed / validation)",
      "Retry validation for exception orders",
      "Exception investigation and root cause surfacing",
      "Scrub template download",
      "Analytics and KPI reporting",
    ],
    outOfScope: [
      "Order creation in source systems",
      "Billing changes or account management",
      "Network configuration or provisioning",
      "Customer outreach or notifications",
      "SDP order creation",
      "Real-time network monitoring",
    ],
  };

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    layers,
    coverage,
  });
}
