import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { AgentManifest, AgentListItem } from "@disconnect/types/agentManifest";

jest.mock("@disconnect/services/agentManifestService", () => ({
  __esModule: true,
  default: {
    getAgents: jest.fn(),
    getManifest: jest.fn(),
  },
}));

import AgentManifestExplorer from "../AgentManifestExplorer";
import agentManifestService from "@disconnect/services/agentManifestService";

const mockAgents: AgentListItem[] = [
  { id: "GREEN_QCC_ValidationAgent", name: "green", display_name: "Green Validation Agent", version: "1.0", description: "Validates green tickets", source_file: "agent.py", entry_function: "run" },
];

const mockManifest: AgentManifest = {
  version: "2.0",
  agent: { id: "agent-1", name: "Validation Agent", description: "Runs validation", sourceFile: "agent.py", entryFunction: "main" },
  state: {
    schema: "State",
    fields: [
      { name: "ticket_id", type: "string", required: true, description: "Ticket ID" },
      { name: "notes", type: "string", required: false, description: "Notes" },
    ],
  },
  nodes: [
    {
      id: "node-1",
      name: "retrieve_ticket",
      label: "Retrieve Ticket",
      stepIndex: 1,
      description: "Fetch ticket data",
      inputs: ["ticket_id"],
      outputs: ["ticket_data"],
      tool: "OPS",
      toolSource: "internal",
      retryPolicy: { maxAttempts: 3, backoffStrategy: "exponential" },
      onSuccess: "validate_dates",
      onFailure: "end",
    },
  ],
  workflow: { entryNode: "retrieve_ticket", routing: "conditional", edges: [{ from: "retrieve_ticket", condition: "success", to: "end" }] },
  processSteps: [{ step: 1, name: "Retrieve", description: "Get ticket", inputFrom: "start" }],
  rules: [{ id: "r1", category: "validation", rule: "Must have ticket id" }],
  guardrails: [{ id: "g1", description: "No PII leakage" }],
  coverage: { inScope: ["orders"], outOfScope: ["billing"] },
  dependencies: { downstreamAgents: ["disconnect_agent"], mcpTools: ["casper"], databases: ["orion"], envVars: ["API_URL"] },
};

describe("AgentManifestExplorer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows a loading skeleton before data resolves", () => {
    (agentManifestService.getAgents as jest.Mock).mockReturnValue(new Promise(() => {}));
    (agentManifestService.getManifest as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { container } = render(<AgentManifestExplorer />);
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
  });

  it("shows an error message when the manifest fails to load", async () => {
    (agentManifestService.getAgents as jest.Mock).mockResolvedValue([]);
    (agentManifestService.getManifest as jest.Mock).mockRejectedValue(new Error("boom"));
    render(<AgentManifestExplorer />);
    expect(await screen.findByText("Failed to load agent manifest")).toBeInTheDocument();
  });

  it("renders the agent header and available agents list once loaded", async () => {
    (agentManifestService.getAgents as jest.Mock).mockResolvedValue(mockAgents);
    (agentManifestService.getManifest as jest.Mock).mockResolvedValue(mockManifest);
    render(<AgentManifestExplorer />);
    expect(await screen.findByText("Validation Agent")).toBeInTheDocument();
    expect(screen.getByText("Green Validation Agent")).toBeInTheDocument();
  });

  it("renders workflow nodes and expands a node card to show details", async () => {
    (agentManifestService.getAgents as jest.Mock).mockResolvedValue([]);
    (agentManifestService.getManifest as jest.Mock).mockResolvedValue(mockManifest);
    render(<AgentManifestExplorer />);
    await screen.findByText("Retrieve Ticket");
    fireEvent.click(screen.getByText("Retrieve Ticket"));
    expect(screen.getByText("Inputs")).toBeInTheDocument();
    expect(screen.getByText("Outputs")).toBeInTheDocument();
  });

  it("toggles a collapsible section (state fields) open and closed", async () => {
    (agentManifestService.getAgents as jest.Mock).mockResolvedValue([]);
    (agentManifestService.getManifest as jest.Mock).mockResolvedValue(mockManifest);
    render(<AgentManifestExplorer />);
    await screen.findByText("Retrieve Ticket");
    fireEvent.click(screen.getByText("State Schema (State)"));
    expect(screen.getByText("ticket_id")).toBeInTheDocument();
    fireEvent.click(screen.getByText("State Schema (State)"));
    expect(screen.queryByText("ticket_id")).not.toBeInTheDocument();
  });

  it("renders coverage, rules, and guardrails sections", async () => {
    (agentManifestService.getAgents as jest.Mock).mockResolvedValue([]);
    (agentManifestService.getManifest as jest.Mock).mockResolvedValue(mockManifest);
    render(<AgentManifestExplorer />);
    await screen.findByText("Retrieve Ticket");
    expect(screen.getByText("orders")).toBeInTheDocument();
    expect(screen.getByText("billing")).toBeInTheDocument();
  });
});
