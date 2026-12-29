import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../ValidationWorkflowWidget.css", () => ({}), { virtual: true });

const mockStoreState = {
  validatingTicketId: null as string | null,
  toolPipelines: [] as { toolName: string; steps: { id: string; label: string; status: string }[] }[],
};

jest.mock("@disconnect/store", () => ({
  useAppStore: jest.fn((selector: (s: typeof mockStoreState) => unknown) => selector(mockStoreState)),
}));

import {
  CheckStatusProgress,
  CheckStatusCard,
  ValidationProgress,
  ValidationResultCard,
} from "../ValidationWorkflowWidget";

describe("CheckStatusProgress", () => {
  it("renders the fetching-ticket-details message", () => {
    render(<CheckStatusProgress />);
    expect(screen.getByText("Fetching Ticket Details")).toBeInTheDocument();
  });
});

describe("CheckStatusCard", () => {
  it("returns null when the result can't be parsed", () => {
    const { container } = render(<CheckStatusCard result={"not json"} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the ticket id and status from the simplified format", () => {
    render(<CheckStatusCard result={JSON.stringify({ ticket_id: "TKT-1", ticket_status: "in_progress" })} />);
    expect(screen.getByText("Ticket #TKT-1")).toBeInTheDocument();
    expect(screen.getByText("in_progress")).toBeInTheDocument();
  });

  it("renders rich ticket details from the detailed validation_runs format", () => {
    const raw = JSON.stringify({
      details: {
        ticket_id: "TKT-2",
        ticket_status: "completed",
        validation_data: {
          validation_runs: [
            { nodes_progress: { retrieve_ticket: { data: { customer_name: "Acme Corp", billing_account_number: "ACC-1" } } } },
          ],
        },
      },
    });
    render(<CheckStatusCard result={raw} />);
    expect(screen.getByText("Acme Corp")).toBeInTheDocument();
    expect(screen.getByText("ACC-1")).toBeInTheDocument();
  });
});

describe("ValidationProgress", () => {
  it("renders without crashing when there are no pipeline steps", () => {
    const { container } = render(<ValidationProgress />);
    expect(container).toBeInTheDocument();
  });

  it("renders dynamic nodes built from store pipeline steps", () => {
    mockStoreState.toolPipelines = [
      { toolName: "agent_validation_1", steps: [{ id: "validate_dates", label: "Validate Dates", status: "processing" }] },
    ];
    render(<ValidationProgress />);
    expect(screen.getByText("Validate Dates")).toBeInTheDocument();
  });
});

describe("ValidationResultCard", () => {
  it("renders a passed overall result with node details", () => {
    const result = [
      "Node 1: Validate Dates",
      "Status: ✅ PASSED",
      "",
      "Overall Status: ✅ PASSED",
      "",
      "• ticket_id: TKT-1",
      "• service_id: SVC-1",
    ].join("\n");
    render(<ValidationResultCard result={result} />);
    expect(screen.getAllByText("Validation Passed").length).toBeGreaterThan(0);
    expect(screen.getByText("Validate Dates")).toBeInTheDocument();
    expect(screen.getByText(/Ticket #TKT-1/)).toBeInTheDocument();
  });

  it("renders a failed overall result with a failed node badge", () => {
    const result = [
      "Node 1: Check BSD",
      "Status: ❌ FAILED",
      "",
      "Overall Status: ❌ FAILED",
    ].join("\n");
    render(<ValidationResultCard result={result} />);
    expect(screen.getAllByText("Validation Failed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
  });

  it("renders parsed validation errors", () => {
    const result = [
      "Overall Status: FAILED",
      "",
      "VALIDATION ERRORS:",
      "1. Missing ticket id",
      "2. Invalid date range",
    ].join("\n");
    render(<ValidationResultCard result={result} />);
    expect(screen.getByText("Missing ticket id")).toBeInTheDocument();
    expect(screen.getByText("Invalid date range")).toBeInTheDocument();
  });
});
