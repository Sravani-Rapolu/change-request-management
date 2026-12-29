import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../DfocOverrideWidget.css", () => ({}), { virtual: true });

import { DfocOverrideProgress, DfocOverrideResultCard } from "../DfocOverrideWidget";

describe("DfocOverrideProgress", () => {
  it("renders the ticket id when provided", () => {
    render(<DfocOverrideProgress ticketId="TKT-1" />);
    expect(screen.getByText(/DFOC Override — Ticket #TKT-1/)).toBeInTheDocument();
  });

  it("renders without a ticket id", () => {
    render(<DfocOverrideProgress />);
    expect(screen.getByText("DFOC Override")).toBeInTheDocument();
  });
});

describe("DfocOverrideResultCard", () => {
  it("returns null when the result can't be parsed", () => {
    const { container } = render(<DfocOverrideResultCard result={"not json"} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the success state from an explicit status field", () => {
    render(
      <DfocOverrideResultCard
        result={JSON.stringify({
          status: "OVERRIDDEN",
          ticket_id: "TKT-1",
          core_node_status_before: "FAILED",
          action_taken: "Manual override",
          message: "Override applied",
        })}
      />
    );
    expect(screen.getByText("DFOC Override Successful")).toBeInTheDocument();
    expect(screen.getByText("#TKT-1")).toBeInTheDocument();
    expect(screen.getByText("FAILED")).toBeInTheDocument();
    expect(screen.getByText("Manual override")).toBeInTheDocument();
    expect(screen.getByText("Override applied")).toBeInTheDocument();
  });

  it("infers SUCCESS status from a {success:true} backend response", () => {
    render(<DfocOverrideResultCard result={JSON.stringify({ success: true, ticket_id: "TKT-2" })} />);
    expect(screen.getByText("DFOC Override Successful")).toBeInTheDocument();
  });

  it("infers FAILED status from a {success:false} backend response and shows an error message", () => {
    render(<DfocOverrideResultCard result={JSON.stringify({ success: false, error: "Node unreachable" })} />);
    expect(screen.getByText("DFOC Override Failed")).toBeInTheDocument();
    expect(screen.getByText("Node unreachable")).toBeInTheDocument();
  });

  it("falls back to a default error message when none is provided", () => {
    render(<DfocOverrideResultCard result={JSON.stringify({ status: "FAILED" })} />);
    expect(screen.getByText("DFOC override failed")).toBeInTheDocument();
  });

  it("shows the ticket id in the failure card footer when present", () => {
    render(<DfocOverrideResultCard result={JSON.stringify({ status: "FAILED", ticket_id: "TKT-3" })} />);
    expect(screen.getByText("Ticket: #TKT-3")).toBeInTheDocument();
  });
});
